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

    console.log('2. Testing campus lost item submission & geofence protection...');
    const offCampusForm = new FormData();
    offCampusForm.append('item_name', 'Off Campus Item');
    offCampusForm.append('category', 'Bags and Backpacks');
    offCampusForm.append('description', 'Should be rejected because it is outside campus radius.');
    offCampusForm.append('date_lost', '2026-12-09');
    offCampusForm.append('last_known_location', 'Far Away City');
    offCampusForm.append('area', 'Central Library');
    offCampusForm.append('latitude', '19.0760');
    offCampusForm.append('longitude', '72.8777');
    offCampusForm.append('colour', 'Black');
    const offCampusRes = await req('/items/lost', { method: 'POST', body: offCampusForm }, ownerToken);
    assert.equal(offCampusRes.status, 400);

    const lostForm = new FormData();
    lostForm.append('item_name', 'Blue Patagonia Backpack');
    lostForm.append('category', 'Bags and Backpacks');
    lostForm.append('description', 'Navy blue 28L Patagonia daypack with laptop sleeve and side water bottle pocket.');
    lostForm.append('date_lost', '2026-12-09');
    lostForm.append('time_lost', '10:30');
    lostForm.append('last_known_location', 'Central Library 2nd Floor Reading Room');
    lostForm.append('area', 'Central Library');
    lostForm.append('latitude', '12.9724');
    lostForm.append('longitude', '77.5942');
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
    foundForm.append('category', 'Bags and Backpacks');
    foundForm.append('description', 'Found a navy blue Patagonia backpack near Central Library study stairs with a red carabiner.');
    foundForm.append('date_found', '2026-12-09');
    foundForm.append('time_found', '11:45');
    foundForm.append('location_found', 'Central Library Entrance Desk');
    foundForm.append('area', 'Central Library');
    foundForm.append('latitude', '12.9725');
    foundForm.append('longitude', '77.5943');
    foundForm.append('colour', 'Navy Blue');
    foundForm.append('brand_model', 'Patagonia');
    foundForm.append('visible_characteristics', 'Red carabiner on top handle and enamel pin on strap');
    foundForm.append('possession_status', 'Left at Central Library Helpdesk');
    foundForm.append('preferred_handover_location', 'Central Library Front Helpdesk');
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

    console.log('8. Testing high-value Campus Student ID escalation & Admin resolution...');
    const idLostForm = new FormData();
    idLostForm.append('item_name', 'University Student ID Card');
    idLostForm.append('category', 'Student ID & Access Cards');
    idLostForm.append('description', 'Lost blue campus student ID lanyard near Engineering Wing.');
    idLostForm.append('date_lost', '2026-12-09');
    idLostForm.append('last_known_location', 'Engineering & CS Wing Corridor');
    idLostForm.append('area', 'Engineering & CS Wing');
    idLostForm.append('colour', 'Navy Blue');
    idLostForm.append('confidential_details', 'Roll number ending 9912 CSE Batch 2026');
    await req('/items/lost', { method: 'POST', body: idLostForm }, ownerToken);

    const idFoundForm = new FormData();
    idFoundForm.append('item_name', 'Student ID Card on Blue Lanyard');
    idFoundForm.append('category', 'Student ID & Access Cards');
    idFoundForm.append('description', 'Found a student ID card on a navy blue lanyard outside CS Lab.');
    idFoundForm.append('date_found', '2026-12-09');
    idFoundForm.append('location_found', 'Engineering & CS Wing Lab Lobby');
    idFoundForm.append('area', 'Engineering & CS Wing');
    idFoundForm.append('colour', 'Navy Blue');
    idFoundForm.append('preferred_handover_location', 'CSE Department Office');
    const idFoundRes = await req('/items/found', { method: 'POST', body: idFoundForm }, finderToken);
    const idMatchId = idFoundRes.data.matchesDiscovered[0].matchId as number;

    await req(`/matches/${idMatchId}/verification/start`, { method: 'POST' }, ownerToken);
    await req(
      `/matches/${idMatchId}/verification/answer`,
      { method: 'POST', body: JSON.stringify({ answer: 'Roll number ending 9912 CSE Batch 2026' }) },
      ownerToken
    );
    const idAns2 = await req(
      `/matches/${idMatchId}/verification/answer`,
      { method: 'POST', body: JSON.stringify({ answer: 'University Student ID Card Navy Blue lanyard Engineering Wing' }) },
      ownerToken
    );
    assert.equal(idAns2.data.session.status, 'Additional Verification Required');

    const idAns3 = await req(
      `/matches/${idMatchId}/verification/answer`,
      { method: 'POST', body: JSON.stringify({ answer: 'Last seen at Engineering & CS Wing Corridor on 2026-12-09' }) },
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
