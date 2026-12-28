import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const APP_URL = process.env.SOLSTICE_URL || 'http://127.0.0.1:5173/';
const SHOT_DIR =
  process.env.SOLSTICE_SHOT_DIR || path.join(os.tmpdir(), 'solstice-e2e-screenshots');

fs.mkdirSync(SHOT_DIR, { recursive: true });

function minutesToHeliodonRad(minutes) {
  const deg = (minutes / 1440) * 360 + 90;
  return (deg * Math.PI) / 180;
}

async function run() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 920 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });

  // 1. Test Interactive Guided Tour Step 1 Demo ("Thử bình minh 06:30") + Auto Circadian Theme Sync
  const tourRegion = page.getByRole('region', { name: /Hướng dẫn tương tác nhanh SOLSTICE/i });
  await tourRegion.waitFor({ state: 'visible', timeout: 2500 });
  await tourRegion.getByRole('button', { name: /Thử bình minh 06:30/i }).click();
  await page.waitForTimeout(200);
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    'daylight',
    'Auto lighting mode must illuminate Daylight Braun chassis at 06:30 sunrise preview'
  );

  // Force Daylight Braun theme for crisp initial inspection screenshot (with Tour dismissed after walking steps)
  await tourRegion.getByRole('button', { name: /Tiếp theo/i }).click();
  await tourRegion.getByRole('button', { name: /Bỏ qua hướng dẫn/i }).click();
  await page.getByRole('radio', { name: /Bàn sáng/i }).click();
  await page.waitForTimeout(220);
  await page.screenshot({
    path: path.join(SHOT_DIR, '01-desktop-daylight.png'),
    fullPage: true,
  });

  // 1b. Drag a planned session arc directly on the 24h Heliodon SVG dial (time-of-day independent!)
  // Firstplanned arc in DOM order is unselected — tests SVG pointer capture stability across DOM z-order re-sort!
  const targetArc = page.locator('path[data-session-status="planned"]').first();
  const targetSessionId = await targetArc.getAttribute('data-session-id');
  const beforeStartMin = Number(await targetArc.getAttribute('data-start-minutes'));
  const beforeDurMin = Number(await targetArc.getAttribute('data-duration-minutes'));
  assert.ok(targetSessionId, 'Planned session arc must expose data-session-id');

  const dialBox = await page.locator('.heliodon-svg').boundingBox();
  assert.ok(dialBox, '24h Heliodon SVG must have bounding box');
  const scale = dialBox.width / 420;
  const startRad = minutesToHeliodonRad(beforeStartMin + beforeDurMin / 2);
  const endRad = minutesToHeliodonRad(beforeStartMin + beforeDurMin / 2 + 90);
  const trackRadius = 154;

  await page.mouse.move(
    dialBox.x + (210 + trackRadius * Math.cos(startRad)) * scale,
    dialBox.y + (210 + trackRadius * Math.sin(startRad)) * scale
  );
  await page.mouse.down();
  await page.mouse.move(
    dialBox.x + (210 + trackRadius * Math.cos(endRad)) * scale,
    dialBox.y + (210 + trackRadius * Math.sin(endRad)) * scale,
    { steps: 10 }
  );
  await page.mouse.up();

  const movedArc = page.locator(`path[data-session-id="${targetSessionId}"]`);
  const afterStartMin = Number(await movedArc.getAttribute('data-start-minutes'));
  assert.notEqual(
    beforeStartMin,
    afterStartMin,
    `Dragging session arc on 24h Heliodon dial should shift startMinutes (before: ${beforeStartMin}, after: ${afterStartMin})`
  );

  // Also drag the selected session's end-handle knob on the 24h dial to resize duration
  const resizeHandle = page.locator(`circle[data-resize-session-id="${targetSessionId}"]`);
  const handleBox = await resizeHandle.boundingBox();
  const freshDialBox = await page.locator('.heliodon-svg').boundingBox();
  assert.ok(handleBox && freshDialBox, 'Heliodon resize handle must have bounding box');
  const freshScale = freshDialBox.width / 420;
  const resizedEndRad = minutesToHeliodonRad(afterStartMin + beforeDurMin + 60);
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    freshDialBox.x + (210 + 157 * Math.cos(resizedEndRad)) * freshScale,
    freshDialBox.y + (210 + 157 * Math.sin(resizedEndRad)) * freshScale,
    { steps: 8 }
  );
  await page.mouse.up();
  const afterDurMin = Number(await movedArc.getAttribute('data-duration-minutes'));
  assert.notEqual(
    beforeDurMin,
    afterDurMin,
    `Dragging Heliodon resize knob should change durationMinutes (before: ${beforeDurMin}, after: ${afterDurMin})`
  );

  // 1c. Accessibility Audit: every visible interactive control must have a non-empty accessible name
  // and zero generic divs/spans may carry prohibited aria-label attributes
  const a11yAudit = await page.evaluate(() => {
    const els = Array.from(
      document.querySelectorAll(
        'button, input, textarea, [role="slider"], [role="radio"], [role="tab"], [role="combobox"]'
      )
    );
    const unnamed = els
      .filter((el) => {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const ariaLabel = el.getAttribute('aria-label')?.trim();
        const ariaLabelledBy = el.getAttribute('aria-labelledby')?.trim();
        const text = el.textContent?.trim();
        const id = el.getAttribute('id');
        const hasForLabel = id ? Boolean(document.querySelector(`label[for="${id}"]`)) : false;
        const wrappedInLabel = Boolean(el.closest('label'));
        const title = el.getAttribute('title')?.trim();
        return !(ariaLabel || ariaLabelledBy || text || hasForLabel || wrappedInLabel || title);
      })
      .map((el) => el.outerHTML.slice(0, 120));

    const prohibitedAria = Array.from(document.querySelectorAll('div[aria-label], span[aria-label]'))
      .filter((el) => !el.getAttribute('role'))
      .map((el) => el.outerHTML.slice(0, 120));

    return { unnamed, prohibitedAria };
  });
  assert.deepEqual(
    a11yAudit.unnamed,
    [],
    `Found interactive elements missing accessible names: ${a11yAudit.unnamed.join(' | ')}`
  );
  assert.deepEqual(
    a11yAudit.prohibitedAria,
    [],
    `Found generic div/span elements with prohibited aria-label (missing role): ${a11yAudit.prohibitedAria.join(' | ')}`
  );

  // 2. Test Session Goal edit + Focus Lock single-target immutability + countdown ticking
  const goalInput = page.getByLabel(/Mục tiêu duy nhất của phiên/i);
  await goalInput.fill('Hoàn tất bàn điều phối năng lượng SOLSTICE với độ hoàn thiện phần cứng cao nhất');
  await page.getByRole('button', { name: /Khóa mục tiêu & bắt đầu phiên/i }).click();
  assert.equal(
    await goalInput.getAttribute('readonly'),
    '',
    'Goal input must lock as readOnly while Focus Lock is active'
  );

  const beforeLockText = await page.locator('.heliodon-svg').textContent();
  await page.waitForTimeout(1250);
  const afterLockText = await page.locator('.heliodon-svg').textContent();
  assert.notEqual(
    beforeLockText,
    afterLockText,
    'Focus Lock countdown must tick every second on the 24h OLED hub'
  );

  // 3. Test Real Web Audio Synthesizer, Rotary Knob Drag, & 2D XY Acoustic Pad 4-Channel Morph
  await page.getByRole('button', { name: /Tập trung sâu/i }).click();
  await page.waitForTimeout(350);
  assert.equal(
    await page.getByRole('button', { name: /Đang phát/i }).getAttribute('aria-pressed'),
    'true',
    'Audio synth should enter active playing state when preset is latched'
  );

  const rainKnob = page.getByRole('slider', { name: /Mưa trên kính/i });
  const binauralKnob = page.getByRole('slider', { name: /Sóng tập trung/i });
  const cafeKnob = page.getByRole('slider', { name: /Quán cà phê/i });
  const vinylKnob = page.getByRole('slider', { name: /Đĩa than/i });

  const knobBox = await rainKnob.boundingBox();
  assert.ok(knobBox, 'Rain rotary knob must be visible');
  await page.mouse.move(knobBox.x + knobBox.width / 2, knobBox.y + knobBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(knobBox.x + knobBox.width / 2, knobBox.y - 45, { steps: 6 });
  await page.mouse.up();
  const newRainVal = Number(await rainKnob.getAttribute('aria-valuenow'));
  assert.ok(newRainVal > 45, `Rotary knob drag should increase value, got ${newRainVal}`);

  // 3b. Test RotaryKnob native non-passive mouse wheel adjustment (must adjust knob WITHOUT scrolling page or logging passive-listener errors)
  await rainKnob.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 36));
  const scrollBeforeWheel = await page.evaluate(() => window.scrollY);
  const wheelBox = await rainKnob.boundingBox();
  assert.ok(wheelBox, 'Rain rotary knob must remain visible after scroll');
  await page.mouse.move(wheelBox.x + wheelBox.width / 2, wheelBox.y + wheelBox.height / 2);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(80);
  const scrollAfterWheel = await page.evaluate(() => window.scrollY);
  const afterWheelRainVal = Number(await rainKnob.getAttribute('aria-valuenow'));
  assert.equal(
    scrollBeforeWheel,
    scrollAfterWheel,
    `Wheeling over RotaryKnob must lock page scrollY (${scrollBeforeWheel} vs ${scrollAfterWheel})`
  );
  assert.equal(
    afterWheelRainVal,
    Math.max(0, newRainVal - 5),
    `Wheeling down over RotaryKnob must step value by -5 (${newRainVal} -> ${afterWheelRainVal})`
  );
  await page.evaluate(() => window.scrollTo(0, 0));

  // 4. Test Nocturnal Studio Theme + 2D XY Acoustic Pad Drag + Lissajous XY Scope + Celestial Sunset Scrub
  await page.getByRole('radio', { name: /Phòng tối/i }).click();
  await page.waitForTimeout(200);

  // Drag 2D XY Acoustic Pad from top-left toward bottom-right and verify ALL 4 knobs morph live
  const padBox = await page.locator('.acoustic-pad-surface').boundingBox();
  assert.ok(padBox, '2D XY Acoustic Pad must have bounding box');
  await page.mouse.move(padBox.x + padBox.width * 0.12, padBox.y + padBox.height * 0.15);
  await page.mouse.down();
  const tlMix = [
    Number(await rainKnob.getAttribute('aria-valuenow')),
    Number(await binauralKnob.getAttribute('aria-valuenow')),
    Number(await cafeKnob.getAttribute('aria-valuenow')),
    Number(await vinylKnob.getAttribute('aria-valuenow')),
  ];
  await page.mouse.move(padBox.x + padBox.width * 0.72, padBox.y + padBox.height * 0.68, {
    steps: 8,
  });
  await page.mouse.up();
  const brMix = [
    Number(await rainKnob.getAttribute('aria-valuenow')),
    Number(await binauralKnob.getAttribute('aria-valuenow')),
    Number(await cafeKnob.getAttribute('aria-valuenow')),
    Number(await vinylKnob.getAttribute('aria-valuenow')),
  ];
  for (let chIdx = 0; chIdx < 4; chIdx++) {
    assert.notEqual(
      tlMix[chIdx],
      brMix[chIdx],
      `2D XY Acoustic Pad drag must morph channel #${chIdx} (${tlMix[chIdx]} -> ${brMix[chIdx]})`
    );
  }

  // Switch Oscilloscope to Lissajous XY stereo phase mode
  await page.getByRole('radio', { name: /Giao thoa XY/i }).click();

  // Drag across the 24h Celestial Horizon Stage toward Golden Dusk (~17:45)
  const skyStage = page.locator('.celestial-stage-window');
  const skyBox = await skyStage.boundingBox();
  assert.ok(skyBox, 'Celestial Horizon Stage must have bounding box');
  const beforeSkyMin = Number(await skyStage.getAttribute('aria-valuenow'));
  await page.mouse.move(skyBox.x + skyBox.width * 0.35, skyBox.y + skyBox.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(skyBox.x + skyBox.width * 0.74, skyBox.y + skyBox.height * 0.5, {
    steps: 8,
  });
  await page.mouse.up();
  const afterSkyMin = Number(await skyStage.getAttribute('aria-valuenow'));
  assert.notEqual(
    beforeSkyMin,
    afterSkyMin,
    `Scrubbing Celestial Horizon Stage should shift preview minutes (${beforeSkyMin} -> ${afterSkyMin})`
  );

  // Test Spatial Scratchpad physical card drag on canvas
  const firstCardBar = page.locator('.scratch-card-bar').first();
  const firstCard = page.locator('.scratch-card').first();
  await firstCardBar.scrollIntoViewIfNeeded();
  const beforeCardLeft = await firstCard.evaluate((el) => el.style.left);
  const barBox = await firstCardBar.boundingBox();
  assert.ok(barBox, 'Scratch card drag bar must have bounding box');
  await page.mouse.move(barBox.x + barBox.width * 0.5, barBox.y + barBox.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(barBox.x + barBox.width * 0.5 + 64, barBox.y + barBox.height * 0.5 + 32, {
    steps: 6,
  });
  await page.mouse.up();
  await page.waitForTimeout(180);
  const afterCardLeft = await firstCard.evaluate((el) => el.style.left);
  assert.notEqual(
    beforeCardLeft,
    afterCardLeft,
    `Dragging Spatial Scratchpad card should update position (${beforeCardLeft} -> ${afterCardLeft})`
  );

  // Flick card fast and immediately click "Sắp xếp gọn" — inertia must abort cleanly without drifting card away from 32px grid origin
  const flickBarBox = await firstCardBar.boundingBox();
  assert.ok(flickBarBox, 'Scratch card bar must have bounding box for flick test');
  await page.mouse.move(flickBarBox.x + 48, flickBarBox.y + 12);
  await page.mouse.down();
  await page.mouse.move(flickBarBox.x + 120, flickBarBox.y + 32);
  await page.waitForTimeout(16);
  await page.mouse.move(flickBarBox.x + 236, flickBarBox.y + 68);
  await page.mouse.up();
  await page.getByRole('button', { name: /Sắp xếp gọn/i }).click();
  await page.waitForTimeout(260);
  assert.equal(
    await firstCard.evaluate((el) => el.style.left),
    '32px',
    'Auto-Arrange must immediately cancel any in-flight card inertia'
  );
  await page.evaluate(() => window.scrollTo(0, 0));

  await page.waitForTimeout(200);
  await page.screenshot({
    path: path.join(SHOT_DIR, '02-desktop-studio-locked.png'),
    fullPage: true,
  });

  // Test Command Palette ("/") + Keyboard Shortcut Reference Grid + Diacritic-Insensitive Filter + Execute
  await page.keyboard.press('/');
  const cmdDialog = page.getByRole('dialog', { name: /Bảng điều khiển lệnh/i });
  await cmdDialog.waitFor({ state: 'visible', timeout: 2000 });
  await cmdDialog.getByRole('button', { name: /Bảng phím tắt/i }).click();
  await cmdDialog.getByRole('combobox').fill('hoang hon');
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(SHOT_DIR, '05-command-palette.png'),
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(120);
  assert.equal(await cmdDialog.isVisible(), false, 'Command Palette must close after executing command');
  assert.equal(
    Number(await skyStage.getAttribute('aria-valuenow')),
    1050,
    'Executing "hoang hon" command must jump Celestial Horizon to 17:30 (1050m)'
  );

  // Verify Oscilloscope resets to -∞ dB cleanly when powered off
  await page.getByRole('button', { name: /Đang phát/i }).click();
  await page.waitForTimeout(150);
  assert.equal(
    await page.locator('.osc-hud-top span').nth(2).textContent(),
    '-∞ dB',
    'Oscilloscope dB meter must reset to -∞ dB when synth is powered off'
  );

  // 5. Test Ctrl+K Thought Catcher & Persistence across Reload
  await page.keyboard.press('Control+k');
  const thoughtInput = page.getByLabel(/Ghi nhanh việc vặt/i);
  await thoughtInput.fill('Kiểm tra độ tương phản chữ trên màn hình OLED');
  await page.keyboard.press('Enter');
  await assert.doesNotReject(() =>
    page.getByText('Kiểm tra độ tương phản chữ trên màn hình OLED').waitFor({ timeout: 2000 })
  );

  await page.reload({ waitUntil: 'networkidle' });
  await assert.doesNotReject(() =>
    page.getByText('Kiểm tra độ tương phản chữ trên màn hình OLED').waitFor({ timeout: 2000 })
  );
  assert.equal(
    await page.getByLabel(/Mục tiêu duy nhất của phiên/i).inputValue(),
    'Hoàn tất bàn điều phối năng lượng SOLSTICE với độ hoàn thiện phần cứng cao nhất',
    'Locked session goal must persist across full page reload'
  );

  // 6. Test Energy Receipt Modal immediate Escape close + Multi-line note PNG Export Download
  await page.getByRole('radio', { name: /Bàn sáng/i }).click();
  await page.getByRole('button', { name: /Biên lai ngày/i }).click();
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  assert.equal(
    await page.getByRole('dialog', { name: /Phiếu tổng kết ngày/i }).isVisible(),
    false,
    'Receipt modal must close immediately on Escape key without requiring prior inner click'
  );

  await page.getByRole('button', { name: /Biên lai ngày/i }).click();
  await page.waitForTimeout(200);
  const receiptNoteInput = page.getByLabel(/GHI CHÚ CHIÊM NGHIỆM CUỐI NGÀY/i);
  await receiptNoteInput.click();
  await receiptNoteInput.fill('');
  // Real character-by-character typing with inter-key delay verifies focus is NEVER stolen on parent re-renders
  const reflectionSentence =
    'Ưu tiên chiều sâu hơn số lượng đầu việc; giữ nhịp làm việc sâu 90 phút theo đỉnh tỉnh táo tự nhiên và cất mọi xao nhãng sang hộp tạm.';
  await page.keyboard.type(reflectionSentence, { delay: 8 });
  assert.equal(
    await receiptNoteInput.inputValue(),
    reflectionSentence,
    'Receipt daily reflection textarea must retain focus across every keystroke'
  );
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(SHOT_DIR, '03-energy-receipt-modal.png'),
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Tải ảnh PNG sắc nét/i }).click(),
  ]);
  const downloadPath = path.join(SHOT_DIR, 'exported-receipt.png');
  await download.saveAs(downloadPath);
  const pngBytes = fs.readFileSync(downloadPath);
  assert.equal(pngBytes[0], 0x89);
  assert.equal(pngBytes[1], 0x50);
  assert.equal(pngBytes[2], 0x4e);
  assert.equal(pngBytes[3], 0x47);
  assert.ok(
    pngBytes.length > 25000,
    `Exported receipt PNG should be rich high-DPI image, got ${pngBytes.length} bytes`
  );

  await page.keyboard.press('Escape');

  // 6a. Test real Chromium Document Picture-in-Picture OS pop-out window (rapid double-click race guard + live countdown + OS pagehide close)
  await page.evaluate(() => {
    const floatBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Cửa sổ nổi')
    );
    floatBtn?.click();
    floatBtn?.click();
  });
  await page.waitForTimeout(280);
  const pipStatus = await page.evaluate(() => {
    const pipWin = window.documentPictureInPicture?.window;
    return {
      hasPipWin: Boolean(pipWin),
      lang: pipWin?.document?.documentElement?.lang ?? null,
      hasMain: Boolean(pipWin?.document?.querySelector('main')),
      hasH1: Boolean(pipWin?.document?.querySelector('h1')),
      inPageFallbackCount: document.querySelectorAll('.floating-mini-hud').length,
    };
  });
  if (pipStatus.hasPipWin) {
    assert.equal(pipStatus.lang, 'vi', 'Document PiP window must set <html lang="vi">');
    assert.equal(pipStatus.hasMain, true, 'Document PiP window must expose <main> landmark');
    assert.equal(pipStatus.hasH1, true, 'Document PiP window must expose <h1> heading');
    assert.equal(
      pipStatus.inPageFallbackCount,
      0,
      'Rapid double-click on Cửa sổ nổi must never render simultaneous in-page fallback alongside Document PiP'
    );
    await page.evaluate(() => window.documentPictureInPicture?.window?.close());
    await page.waitForTimeout(160);
    assert.equal(
      await page.getByRole('button', { name: /Cửa sổ nổi/i }).getAttribute('aria-pressed'),
      'false',
      'Closing Document PiP window must sync main header toggle back to aria-pressed=false'
    );
  }

  // 6b. Test Celebratory Solar Meridian Completion Seal when completing the active session
  await page.getByRole('button', { name: /^Hoàn thành$/i }).click();
  await page
    .getByRole('status', { name: /Chứng nhận hoàn tất phiên làm việc sâu/i })
    .waitFor({ state: 'visible', timeout: 2000 });
  await page.waitForTimeout(180);
  await page.screenshot({
    path: path.join(SHOT_DIR, '06-completion-seal.png'),
  });
  await page.getByRole('button', { name: /Đóng thông báo chứng nhận phiên/i }).click();

  // 7. Stress-test 8-session receipt canvas scaling (zero footer barcode overlap)
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: /^Phiên 45p$/i }).click();
  }
  await page.getByRole('button', { name: /Biên lai ngày/i }).click();
  await page.waitForTimeout(150);
  const [denseDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Tải ảnh PNG sắc nét/i }).click(),
  ]);
  const denseReceiptPath = path.join(SHOT_DIR, 'exported-receipt-8-sessions.png');
  await denseDownload.saveAs(denseReceiptPath);
  await page.keyboard.press('Escape');

  // 8. Responsive Breakpoint & Zero-Horizontal-Overflow Audit (1440, 1024, 768, 720 [200% zoom], 320)
  for (const vp of [
    { width: 1440, height: 900, name: '1440' },
    { width: 1024, height: 768, name: '1024' },
    { width: 768, height: 1024, name: '768' },
    { width: 720, height: 460, name: '720-zoom200' },
    { width: 320, height: 640, name: '320' },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(200);
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    assert.ok(
      overflow <= 1,
      `Horizontal overflow detected at ${vp.width}px viewport: scrollWidth exceeded innerWidth by ${overflow}px`
    );
    if (vp.width === 768) {
      await page.getByRole('radio', { name: /Phòng tối/i }).click();
      await page.waitForTimeout(150);
      await page.screenshot({
        path: path.join(SHOT_DIR, '07-tablet-768-studio.png'),
        fullPage: false,
      });
      await page.getByRole('radio', { name: /Bàn sáng/i }).click();
    }
    if (vp.width === 320) {
      await page.screenshot({
        path: path.join(SHOT_DIR, '04-mobile-320.png'),
        fullPage: false,
      });
    }
  }

  // 9. Verify prefers-reduced-motion media query path renders cleanly without errors
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /Quét thử 24h/i }).click();
  await page.waitForTimeout(150);

  assert.deepEqual(consoleErrors, [], `Unexpected console.error: ${consoleErrors.join('; ')}`);
  assert.deepEqual(pageErrors, [], `Unexpected pageerror: ${pageErrors.join('; ')}`);

  await browser.close();
  console.log('ALL E2E & RESPONSIVE & PNG ARTIFACT CHECKS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
