import assert from 'node:assert/strict';
import http from 'node:http';
import { PNG } from 'pngjs';
import { resetDbForTests } from '../db/database.js';
import { createApp } from '../index.js';
import { hashPassword } from '../auth.js';

function makeTestPngBuffer(rgb: [number, number, number]): Buffer {
  const png = new PNG({ width: 32, height: 32 });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = rgb[0];
    png.data[i + 1] = rgb[1];
    png.data[i + 2] = rgb[2];
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

async function runTests() {
  const db = resetDbForTests(':memory:');
  const app = createApp();

  // Create an admin user for admin flow tests
  db.prepare(
    `INSERT INTO users (full_name, email, password_hash, role) VALUES ('Test Admin', 'admin@test.ai', ?, 'admin')`
  ).run(hashPassword('AdminPass123!'));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  async function req(path: string, opts: RequestInit = {}, token?: string) {
    const headers = new Headers(opts.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (!(opts.body instanceof FormData) && opts.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const resp = await fetch(`${baseUrl}${path}`, { ...opts, headers });
    const data = await resp.json();
    return { status: resp.status, data };
  }

  try {
    console.log('1. Testing registration & login...');
    const ownerReg = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: 'Rohan Sharma',
        email: 'rohan@test.ai',
        password: 'Password123!',
        preferred_notification_method: 'in_app',
      }),
    });
    assert.equal(ownerReg.status, 201);
    const ownerToken = ownerReg.data.token as string;

    const finderReg = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: 'Priya Nair',
        email: 'priya@test.ai',
        password: 'Password123!',
        preferred_notification_method: 'email',
      }),
    });
    assert.equal(finderReg.status, 201);
    const finderToken = finderReg.data.token as string;

    const adminLogin = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@test.ai', password: 'AdminPass123!' }),
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token as string;

    console.log('2. Testing lost item submission with photo upload...');
    const lostForm = new FormData();
    lostForm.append('item_name', 'Blue Patagonia Backpack');
    lostForm.append('category', 'Bags and Luggage');
    lostForm.append('description', 'Navy blue 28L Patagonia daypack with laptop sleeve and side water bottle pocket.');
    lostForm.append('date_lost', '2026-12-09');
    lostForm.append('time_lost', '10:30');
    lostForm.append('last_known_location', 'MG Road Metro Platform 1');
    lostForm.append('city', 'Bengaluru');
    lostForm.append('area', 'MG Road');
    lostForm.append('latitude', '12.9755');
    lostForm.append('longitude', '77.6066');
    lostForm.append('brand_model', 'Patagonia Refugio 28L');
    lostForm.append('colour', 'Navy Blue');
    lostForm.append('distinguishing_marks', 'Yellow mountain enamel pin on front strap');
    lostForm.append('identifying_characteristics', 'Red carabiner clipped to top handle');
    lostForm.append('confidential_details', 'Inside pocket contains silver USB drive labeled THESIS and spare glasses');
    lostForm.append('images', new Blob([new Uint8Array(makeTestPngBuffer([20, 45, 110]))], { type: 'image/png' }), 'backpack.png');

    const lostRes = await req('/items/lost', { method: 'POST', body: lostForm }, ownerToken);
    assert.equal(lostRes.status, 201);
    assert.equal(lostRes.data.item.images.length, 1);

    console.log('3. Testing found item submission & autonomous AI matching...');
    const foundForm = new FormData();
    foundForm.append('item_name', 'Navy Blue Patagonia Daypack');
    foundForm.append('category', 'Bags and Luggage');
    foundForm.append('description', 'Found a navy blue Patagonia backpack near MG Road Metro gate with a red carabiner.');
    foundForm.append('date_found', '2026-12-09');
    foundForm.append('time_found', '11:45');
    foundForm.append('location_found', 'MG Road Metro Exit Staircase');
    foundForm.append('city', 'Bengaluru');
    foundForm.append('area', 'MG Road');
    foundForm.append('latitude', '12.9758');
    foundForm.append('longitude', '77.6069');
    foundForm.append('colour', 'Navy Blue');
    foundForm.append('brand_model', 'Patagonia');
    foundForm.append('visible_characteristics', 'Red carabiner on top handle and enamel pin on strap');
    foundForm.append('possession_status', 'With Finder');
    foundForm.append('preferred_handover_location', 'MG Road Metro Security Booth');
    foundForm.append('images', new Blob([new Uint8Array(makeTestPngBuffer([22, 48, 115]))], { type: 'image/png' }), 'found-bag.png');

    const foundRes = await req('/items/found', { method: 'POST', body: foundForm }, finderToken);
    assert.equal(foundRes.status, 201);
    assert(foundRes.data.matchesDiscovered.length >= 1, 'AI agent should discover match automatically');
    const matchId = foundRes.data.matchesDiscovered[0].matchId as number;
    assert(foundRes.data.matchesDiscovered[0].score >= 70, `Expected high score, got ${foundRes.data.matchesDiscovered[0].score}`);

    console.log('4. Verifying privacy protection (confidential details never leaked)...');
    const finderMatchView = await req(`/matches/${matchId}`, {}, finderToken);
    assert.equal(finderMatchView.status, 200);
    assert.equal(finderMatchView.data.match.lost_item.confidential_details, undefined);
    assert.equal(finderMatchView.data.match.lost_item.distinguishing_marks, undefined);
    assert.equal(finderMatchView.data.match.lost_item.last_known_location, undefined);

    const ownerNotifs = await req('/notifications', {}, ownerToken);
    assert(ownerNotifs.data.notifications.length >= 1, 'Owner should receive match notification');

    console.log('5. Testing AI Ownership Verification workflow...');
    const verStart = await req(`/matches/${matchId}/verification/start`, { method: 'POST' }, ownerToken);
    assert.equal(verStart.status, 200);
    assert(verStart.data.questions.length >= 2);

    const ans1 = await req(
      `/matches/${matchId}/verification/answer`,
      {
        method: 'POST',
        body: JSON.stringify({ answer: 'Inside pocket has my silver USB drive labeled THESIS and spare glasses' }),
      },
      ownerToken
    );
    assert.equal(ans1.status, 200);

    const ans2 = await req(
      `/matches/${matchId}/verification/answer`,
      {
        method: 'POST',
        body: JSON.stringify({ answer: 'There is a yellow mountain enamel pin on the front strap' }),
      },
      ownerToken
    );
    assert.equal(ans2.status, 200);
    assert.equal(ans2.data.session.status, 'Additional Verification Required');

    const ans3 = await req(
      `/matches/${matchId}/verification/answer`,
      {
        method: 'POST',
        body: JSON.stringify({ answer: 'Red carabiner clipped to top handle' }),
      },
      ownerToken
    );
    assert.equal(ans3.status, 200);
    assert.equal(ans3.data.session.status, 'Verification Passed');

    console.log('6. Testing secure messaging, consent gate, and suspicious message moderation...');
    const convRes = await req('/messages/conversations/ensure', { method: 'POST', body: JSON.stringify({ matchId }) }, ownerToken);
    assert.equal(convRes.status, 200);
    const convId = convRes.data.conversation.id as number;

    // Finder hasn't consented yet -> sending must be rejected
    const blockedSend = await req(
      `/messages/conversations/${convId}/send`,
      { method: 'POST', body: JSON.stringify({ content: 'Hi there' }) },
      finderToken
    );
    assert.equal(blockedSend.status, 403);

    await req(`/messages/conversations/${convId}/consent`, { method: 'POST' }, finderToken);

    const cleanSend = await req(
      `/messages/conversations/${convId}/send`,
      { method: 'POST', body: JSON.stringify({ content: 'Hello! Let us meet at MG Road Metro Security Booth at 4 PM.' }) },
      ownerToken
    );
    assert.equal(cleanSend.status, 201);
    assert.equal(cleanSend.data.moderation.isSuspicious, false);

    const suspiciousSend = await req(
      `/messages/conversations/${convId}/send`,
      { method: 'POST', body: JSON.stringify({ content: 'Send me a wire transfer first before I arrive.' }) },
      finderToken
    );
    assert.equal(suspiciousSend.status, 201);
    assert.equal(suspiciousSend.data.moderation.isSuspicious, true);

    console.log('7. Testing 9-stage recovery & dual-party handover confirmation...');
    const sched = await req(
      `/recovery/${matchId}/schedule`,
      {
        method: 'POST',
        body: JSON.stringify({
          suggested_handover_location: 'MG Road Metro Security Booth',
          scheduled_datetime: '2026-12-10T16:00',
        }),
      },
      ownerToken
    );
    assert.equal(sched.status, 200);

    const ownerConfirm = await req(`/recovery/${matchId}/confirm`, { method: 'POST' }, ownerToken);
    assert.equal(ownerConfirm.status, 200);
    assert.equal(ownerConfirm.data.bothConfirmed, false);

    const finderConfirm = await req(`/recovery/${matchId}/confirm`, { method: 'POST' }, finderToken);
    assert.equal(finderConfirm.status, 200);
    assert.equal(finderConfirm.data.bothConfirmed, true);

    const recFinal = await req(`/recovery/${matchId}`, {}, ownerToken);
    assert.equal(recFinal.data.recovery.current_stage, 9);
    assert.equal(recFinal.data.recovery.stage_label, 'Case Closed');

    console.log('8. Testing high-value Identity Document escalation & Admin resolution...');
    const idLostForm = new FormData();
    idLostForm.append('item_name', 'Indian Passport');
    idLostForm.append('category', 'Documents and Identity Cards');
    idLostForm.append('description', 'Lost navy blue passport cover near Central Station.');
    idLostForm.append('date_lost', '2026-12-09');
    idLostForm.append('last_known_location', 'Central Station');
    idLostForm.append('city', 'Bengaluru');
    idLostForm.append('area', 'Majestic');
    idLostForm.append('colour', 'Navy Blue');
    idLostForm.append('confidential_details', 'Last 4 digits 9912 issued in Bengaluru');
    await req('/items/lost', { method: 'POST', body: idLostForm }, ownerToken);

    const idFoundForm = new FormData();
    idFoundForm.append('item_name', 'Passport in Navy Cover');
    idFoundForm.append('category', 'Documents and Identity Cards');
    idFoundForm.append('description', 'Found a passport inside a navy blue holder at Majestic Station.');
    idFoundForm.append('date_found', '2026-12-09');
    idFoundForm.append('location_found', 'Majestic Concourse');
    idFoundForm.append('city', 'Bengaluru');
    idFoundForm.append('area', 'Majestic');
    idFoundForm.append('colour', 'Navy Blue');
    idFoundForm.append('preferred_handover_location', 'Station Police Desk');
    const idFoundRes = await req('/items/found', { method: 'POST', body: idFoundForm }, finderToken);
    const idMatchId = idFoundRes.data.matchesDiscovered[0].matchId as number;

    await req(`/matches/${idMatchId}/verification/start`, { method: 'POST' }, ownerToken);
    await req(
      `/matches/${idMatchId}/verification/answer`,
      { method: 'POST', body: JSON.stringify({ answer: 'Last 4 digits 9912 issued in Bengaluru' }) },
      ownerToken
    );
    const idAns2 = await req(
      `/matches/${idMatchId}/verification/answer`,
      { method: 'POST', body: JSON.stringify({ answer: 'Indian Passport Navy Blue cover lost near Central Station' }) },
      ownerToken
    );
    assert.equal(idAns2.data.session.status, 'Additional Verification Required');

    const idAns3 = await req(
      `/matches/${idMatchId}/verification/answer`,
      { method: 'POST', body: JSON.stringify({ answer: 'Last seen at Central Station Majestic on 2026-12-09' }) },
      ownerToken
    );
    assert.equal(idAns3.data.session.status, 'Admin Review Required');

    const adminApprove = await req(
      `/admin/verifications/${idMatchId}/resolve`,
      { method: 'POST', body: JSON.stringify({ decision: 'approve', admin_notes: 'ID checked in person' }) },
      adminToken
    );
    assert.equal(adminApprove.status, 200);
    assert.equal(adminApprove.data.status, 'Verification Passed');

    console.log('9. Testing Admin analytics & weight tuning...');
    const overview = await req('/admin/overview', {}, adminToken);
    assert.equal(overview.status, 200);
    assert(overview.data.kpis.totalRecoveries >= 1);

    const weightRes = await req(
      '/admin/settings/weights',
      {
        method: 'PUT',
        body: JSON.stringify({ image: 0.3, description: 0.35, location: 0.15, timestamp: 0.1, category: 0.1, reEvaluate: true }),
      },
      adminToken
    );
    assert.equal(weightRes.status, 200);

    console.log('ALL E2E TESTS PASSED!');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
