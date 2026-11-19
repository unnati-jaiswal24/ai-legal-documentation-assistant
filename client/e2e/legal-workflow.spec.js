import{test,expect}from'@playwright/test';
import{writeFile,mkdir}from'node:fs/promises';
const origin='http://127.0.0.1:4181';
async function login(page,email='aarav.mehta@example.in',password='password123'){await page.goto('/login');await page.locator('#login-email').fill(email);await page.locator('#login-password').fill(password);await page.locator('form').getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/workspace|dashboard/);}
async function api(page,method,path,data){const response=await page.request.fetch(`/api${path}`,{method,data,headers:{Origin:origin}});expect(response.ok(),await response.text()).toBeTruthy();return response.status()===204?null:response.json();}
async function preparedDraft(page){const d=await api(page,'POST','/drafts',{templateId:1});const detail=await api(page,'GET',`/drafts/${d.id}`);const vals={effective_date:'2026-11-18',client_name:'Synthetic Client',freelancer_name:'Synthetic Freelancer',fee_amount:'80000',payment_days:'30',notice_days:'14',scope_description:'Synthetic project',deliverables:'Synthetic output',governing_law:'Maharashtra',arbitration_city:'Pune'};await api(page,'PUT',`/drafts/${d.id}/values`,{values:detail.template.fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.id,value:vals[f.fieldKey]}))});return d.id;}
test('signup, manual answers, explicit AI confirmation, generation and immutable download',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/auth?tab=signup');
 const email=`e2e-${Date.now()}@synthetic.invalid`;await page.locator('#signup-name').fill('Synthetic Account');await page.locator('#signup-email').fill(email);await page.locator('#signup-password').fill('Synthetic-password-123');await page.locator('form').getByRole('button',{name:'Create account',exact:true}).click();await expect(page).toHaveURL(/workspace|dashboard/);await page.goto('/documents/new');await page.getByRole('button',{name:'Use this template',exact:true}).first().click();await expect(page).toHaveURL(/documents\/.*\/questions/);const id=page.url().split('/')[4];
 const detail=await api(page,'GET',`/drafts/${id}`);const vals={effective_date:'2026-11-18',client_name:'Synthetic Client',freelancer_name:'Synthetic Freelancer',payment_days:'30',notice_days:'14',scope_description:'Synthetic project',deliverables:'Synthetic output',governing_law:'Maharashtra',arbitration_city:'Pune'};
 for(const f of detail.template.fields)if(Object.hasOwn(vals,f.fieldKey))await page.locator(`[name="${f.fieldKey}"]`).fill(vals[f.fieldKey]);await page.getByRole('button',{name:/Save progress/}).click();
 await api(page,'POST','/ai/intake-chat',{draftId:id,message:'The fee is INR 80000',history:[],consent:true,consentVersion:'ai-consent:v3'});await page.reload();await page.getByRole('button',{name:'Confirm and save value'}).click();await expect(page.locator('[name="fee_amount"]')).toHaveValue('80000');
 await page.goto(`/drafts/${id}/preview`);await page.getByRole('button',{name:'Generate agreement'}).click();await expect(page).toHaveURL(/documents$/);await page.getByRole('button',{name:'View saved version'}).click();await expect(page.getByText('Synthetic Client',{exact:false}).last()).toBeVisible();
 const saved=await api(page,'GET',`/drafts/${id}/documents/1`);const fee=detail.template.fields.find(f=>f.fieldKey==='fee_amount');await api(page,'PUT',`/drafts/${id}/values`,{values:[{fieldId:fee.id,value:'90000'}]});const text=await page.request.get(`/api/drafts/${id}/download/1/txt`);expect(await text.text()).toContain('80000');expect((await api(page,'GET',`/drafts/${id}/documents/1`)).contentHash).toBe(saved.contentHash);expect(await page.evaluate(()=>localStorage.getItem('token'))).toBeNull();expect(errors).toEqual([]);
});
test('saved pre-review, student annotations and feedback, completion and owner result',async({page,browser})=>{
 await login(page);const id=await preparedDraft(page);await api(page,'POST',`/drafts/${id}/generate`,{});await page.goto(`/drafts/${id}/documents`);await page.getByRole('button',{name:'View saved version'}).click();await page.getByLabel(/I agree to send a redacted copy/).check();await page.getByRole('button',{name:'Request advisory pre-review'}).click();await expect(page.getByText('Review the saved project scope.',{exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Request human review of this version'}).click();await page.getByLabel('What should the reviewer examine?').fill('Please review the saved scope and payment.');await page.getByRole('button',{name:'Submit review request'}).click();await expect(page).toHaveURL(/reviews\//);const reviewUrl=page.url();
 const context=await browser.newContext();const student=await context.newPage();await login(student,'student@synthetic.invalid','Synthetic-password-123');await student.goto('/reviews');await student.getByRole('button',{name:'Accept assignment'}).click();await student.getByRole('link',{name:'Open review'}).first().click();await expect(student.getByRole('heading',{name:/Saved AI observations/})).toBeVisible();
 await student.getByLabel('Comment',{exact:true}).first().fill('Check this scope detail with the client.');await student.getByRole('button',{name:'Save annotation'}).first().click();await expect(student.getByText('COMMENT: Check this scope detail with the client.')).toBeVisible();await student.getByRole('button',{name:'Save AI feedback'}).click();await expect(student.getByText('Feedback on scope-note: ACCEPTED')).toBeVisible();
 await student.getByLabel('Summary',{exact:true}).fill('Educational review complete; verify the scope with counsel.');await student.getByLabel('Review outcome',{exact:true}).selectOption('REVIEWED');await student.getByRole('button',{name:'Complete review',exact:true}).click();await expect(student.getByRole('heading',{name:/Review summary/})).toBeVisible();await student.screenshot({path:'/tmp/saraldocs-human-review.png',fullPage:true});await page.goto(reviewUrl);await expect(page.getByText('Educational review complete; verify the scope with counsel.')).toBeVisible();await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'/tmp/saraldocs-review-mobile.png',fullPage:true});await context.close();
});
test('admin clone, validation failure/fix, expert approval and publication through real UI',async({page,browser})=>{
 await login(page,'admin@saraldocs.in');await page.goto('/admin/templates/1');await page.getByRole('button',{name:'Create new version',exact:true}).click();await expect(page).not.toHaveURL(/templates\/1$/);const id=page.url().split('/').at(-1);
 const original=await api(page,'GET',`/admin/templates/${id}`),lookups=await api(page,'GET','/admin/lookups');const states=lookups.states.filter(s=>original.states.some(x=>x.stateCode===s.stateCode));
 for(const state of states)await page.getByLabel(state.stateName,{exact:true}).uncheck();await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByRole('button',{name:'Validate template',exact:true}).click();await expect(page.getByRole('heading',{name:'Template needs changes'})).toBeVisible();for(const state of states)await page.getByLabel(state.stateName,{exact:true}).check();
 await page.getByRole('button',{name:'Add field',exact:true}).click();await page.getByLabel('Field key',{exact:true}).last().fill('synthetic_extra');await page.getByLabel('Label',{exact:true}).last().fill('Synthetic extra');
 await page.getByLabel('Template title',{exact:true}).fill('Synthetic reviewed agreement');await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByRole('button',{name:'Validate template',exact:true}).click();await expect(page.getByRole('heading',{name:'Template validation passed'})).toBeVisible();await page.getByRole('button',{name:'Submit for legal review',exact:true}).click();
 const context=await browser.newContext(),expert=await context.newPage();await login(expert,'advocate.priya@saraldocs.in');await expert.goto(`/legal-review/studio/templates/${id}`);await expert.getByLabel('Review comments',{exact:true}).fill('Synthetic test approval of this exact revision.');await expert.getByRole('button',{name:'Approve submitted template'}).click();await expect(expert.getByText(/APPROVED ·/).first()).toBeVisible();await page.reload();await page.getByRole('button',{name:'Publish approved template'}).click();await expect(page.getByRole('button',{name:'Archive template'})).toBeVisible();await context.close();
});

test('local deterministic generation load smoke with bounded parallel clients',async({page})=>{
 await login(page);const samples=[];let next=0;const count=12,concurrency=4;
 await Promise.all(Array.from({length:concurrency},async()=>{while(next<count){next++;const id=await preparedDraft(page);const started=Date.now();const result=await api(page,'POST',`/drafts/${id}/generate`,{});samples.push(Date.now()-started);expect(result.contentHash).toMatch(/^[a-f0-9]{64}$/);}}));samples.sort((a,b)=>a-b);await mkdir('../evaluation-results',{recursive:true});await writeFile('../evaluation-results/local-deterministic-load_2026-11-18.json',JSON.stringify({scope:'synthetic local smoke, not production capacity',count,concurrency,failures:0,p50Ms:samples[Math.floor(count*.5)],p95Ms:samples[Math.floor(count*.95)],createdAt:new Date().toISOString()},null,2)+'\n');
});

test('password recovery uses a captured delivery link and consumes it once',async({page})=>{
 const email=`recover-${Date.now()}@synthetic.invalid`;await page.goto('/login');await api(page,'POST','/auth/signup',{fullName:'Synthetic Recovery',email,password:'Original-synthetic-password-123'});await api(page,'POST','/auth/logout',{});await page.goto('/login');await page.getByRole('button',{name:'Forgot password?',exact:true}).click();await page.locator('#forgot-email').fill(email);await page.getByRole('button',{name:'Send reset link'}).click();await expect(page.getByText('If an account with that email exists, password reset instructions have been requested.')).toBeVisible();
 let mail;await expect.poll(async()=>{const r=await page.request.get('http://127.0.0.1:4182/fixture/reset-mails');mail=(await r.json()).find(x=>x.to===email);return !!mail;}).toBe(true);const link=mail.text.match(/http:\/\/\S+/)[0];await page.goto(link);await expect(page.locator('#new-password')).toBeVisible();await expect(page).not.toHaveURL(/resetToken/);await page.locator('#new-password').fill('Recovered-synthetic-password-123');await page.locator('#confirm-password').fill('Recovered-synthetic-password-123');await page.getByRole('button',{name:'Update password'}).click();await expect(page.getByText('Password updated. Please sign in again.')).toBeVisible();await login(page,email,'Recovered-synthetic-password-123');const token=new URLSearchParams(new URL(link).hash.slice(1)).get('resetToken');const reuse=await page.request.post('/api/auth/reset-password',{data:{token,newPassword:'Replay-synthetic-password-123'},headers:{Origin:origin}});expect(reuse.status()).toBe(400);
});

test('admin and student dashboards use database records and persist reviewer onboarding and edits', async ({ page, browser }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await login(page, 'admin@saraldocs.in');
  const before = await api(page, 'GET', '/dashboard');
  await page.goto('/dashboard/admin');
  const total = page.getByRole('article').filter({ has: page.getByText('Total users', { exact: true }) });
  await expect(total).toContainText(String(before.users.length));
  await expect(page.getByText(/Status: ready.*fixture:1/)).toBeVisible();
  await page.getByRole('button', { name: 'Onboard expert', exact: true }).click();
  const email = `dashboard-${Date.now()}@synthetic.invalid`;
  await page.getByLabel('Full Name', { exact: true }).fill('Synthetic Onboarded Reviewer');
  await page.getByLabel('Email address', { exact: true }).fill(email);
  await page.getByLabel('Initial Password', { exact: true }).fill('Synthetic-password-123');
  await page.getByLabel('University', { exact: true }).fill('Synthetic Local University');
  await page.getByLabel('Degree', { exact: true }).fill('LLB');
  await page.getByLabel('Additional expertise areas').fill('Privacy, Contracts');
  await page.getByRole('button', { name: 'Complete Onboarding', exact: true }).click();
  await expect(page.getByText(/Expert onboarded successfully/)).toBeVisible();
  const after = await api(page, 'GET', '/dashboard');
  expect(after.users.length).toBe(before.users.length + 1);
  await expect(total).toContainText(String(after.users.length));
  await page.goto('/dashboard/admin/experts');
  await expect(page.getByText('Synthetic Onboarded Reviewer', { exact: true })).toBeVisible();

  const context = await browser.newContext(); const reviewer = await context.newPage();
  reviewer.on('pageerror', e => errors.push(e.message));
  try {
    await login(reviewer, email, 'Synthetic-password-123');
    await expect(reviewer).toHaveURL(/dashboard\/expert$/);
    await expect(reviewer.getByText('Verified expert', { exact: true })).toBeVisible();
    await expect(reviewer.getByText('Synthetic Local University', { exact: true })).toBeVisible();
    const own = await api(reviewer, 'GET', '/dashboard');
    expect(own.users).toHaveLength(1); expect(own.students).toHaveLength(1);
    expect(own.analytics).toBeNull(); expect(own.students[0].completedReviews).toBe(0);
    await reviewer.goto('/dashboard/expert/profile');
    await reviewer.getByLabel('Degree', { exact: true }).fill('LLM');
    await reviewer.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(reviewer.getByText('Profile updated successfully.')).toBeVisible();
    await reviewer.reload();
    await expect(reviewer.getByLabel('Degree', { exact: true })).toHaveValue('LLM');
    await reviewer.goto('/dashboard/admin');
    await expect(reviewer).toHaveURL(/dashboard\/expert$/);
    await expect(reviewer.getByRole('navigation', { name: 'Expert dashboard navigation' })).toBeVisible();
    await reviewer.getByRole('button', { name: 'Open profile menu' }).click();
    await reviewer.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(reviewer).toHaveURL(/login$/);
  } finally { await context.close(); }
  await page.route('**/api/dashboard?*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Synthetic database unavailable.' }) }));
  await page.goto('/dashboard/admin');
  await expect(page.getByRole('alert')).toContainText('Synthetic database unavailable.');
  await expect(page.getByText('1,248', { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('admin confirms user promotions and deletion while cancelled dialogs do not change accounts', async ({ page, browser }) => {
  const context = await browser.newContext();
  const member = await context.newPage();
  const email = `promote-${Date.now()}@synthetic.invalid`;
  try {
    await member.goto('/login');
    const account = await api(member, 'POST', '/auth/signup', { fullName: 'Synthetic Promotion Account', email, password: 'Synthetic-password-123' });
    await login(page, 'admin@saraldocs.in');
    await page.goto('/dashboard/admin/users');
    await page.getByPlaceholder('Search all users').fill(email);
    const row = page.getByRole('row').filter({ hasText: email });
    await row.getByRole('button', { name: 'Promote to admin', exact: true }).click();
    let dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Confirm promotion' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect((await api(page, 'GET', '/dashboard')).users.find(u => u.id === account.user.id).roles).toEqual(['CLIENT']);
    await row.getByRole('button', { name: 'Promote to expert', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('University', { exact: true }).fill('Synthetic University');
    await dialog.getByLabel('Degree', { exact: true }).fill('LLB');
    await dialog.getByLabel('Type the account email to confirm').fill(email);
    await dialog.getByRole('button', { name: 'Confirm promotion', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row).toContainText('EXPERT');
    expect((await member.request.get('/api/me')).status()).toBe(401);
    await login(member, email, 'Synthetic-password-123');
    await expect(member).toHaveURL(/dashboard\/expert$/);

    await row.getByRole('button', { name: 'Promote to admin', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Type the account email to confirm').fill(email);
    await dialog.getByRole('button', { name: 'Confirm promotion', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row).toContainText('ADMIN');
    const promoted = (await api(page, 'GET', '/dashboard')).users.find(u => u.id === account.user.id);
    expect(promoted.roles.sort()).toEqual(['ADMIN', 'CLIENT', 'EXPERT']);
    await login(member, email, 'Synthetic-password-123');
    await expect(member).toHaveURL(/dashboard\/admin$/);

    await row.getByRole('button', { name: 'Delete user', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Delete user', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Type the account email to confirm').fill('wrong@synthetic.invalid');
    await expect(dialog.getByRole('button', { name: 'Confirm deletion' })).toBeDisabled();
    await dialog.getByLabel('Type the account email to confirm').fill(email);
    await dialog.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row).toHaveCount(0);
    expect((await member.request.get('/api/me')).status()).toBe(401);
    expect((await api(page, 'GET', '/dashboard')).users.some(u => u.id === account.user.id)).toBe(false);
    await page.getByPlaceholder('Search all users').fill('admin@saraldocs.in');
    await expect(page.getByRole('row').filter({ hasText: 'admin@saraldocs.in' }).getByRole('button', { name: 'Delete user' })).toBeDisabled();
  } finally { await context.close(); }
});

test('settings persist across sessions and devices, apply preferences and securely change passwords', async ({ page, browser }) => {
  await login(page, 'admin@saraldocs.in');
  const email = `settings-${Date.now()}@synthetic.invalid`;
  const password = 'Original-settings-password-123';
  await api(page, 'POST', '/admin/students', { fullName: 'Synthetic Settings Reviewer', email, password, university: 'Synthetic University', degree: 'LLB', academicYear: 3, expertise: [], verificationStatus: 'VERIFIED' });
  const context = await browser.newContext(); const member = await context.newPage();
  const second = await browser.newContext(); const device = await second.newPage();
  try {
    await member.route('**/api/notifications', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ id: 'synthetic-notification', title: 'Synthetic update', message: 'An unread update.', read: false, createdAt: new Date().toISOString() }]) }));
    await login(member, email, password); await member.goto('/dashboard/expert/settings');
    await expect(member.getByRole('heading', { name: 'Settings', exact: true })).toHaveCount(1);
    await expect(member.getByLabel('Theme', { exact: true })).toHaveValue('system');
    await expect(member.getByLabel('Unread notifications', { exact: true })).toBeVisible();
    await member.getByLabel('Theme', { exact: true }).selectOption('dark');
    await member.getByRole('checkbox', { name: /Reduce page transitions/ }).check();
    await member.getByRole('checkbox', { name: /Show unread notification badge/ }).uncheck();
    await member.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await expect(member.getByText('Settings saved to your account.')).toBeVisible();
    await expect(member.locator('html')).toHaveClass(/dark/);
    await expect(member.locator('html')).toHaveClass(/reduce-motion/);
    await expect(member.getByLabel('Unread notifications', { exact: true })).toHaveCount(0);
    await member.getByRole('button', { name: 'Notifications', exact: true }).click();
    await expect(member.getByText('Synthetic update', { exact: true })).toBeVisible();
    await member.getByRole('button', { name: 'Close notifications' }).click();
    await member.reload();
    await expect(member.getByLabel('Theme', { exact: true })).toHaveValue('dark');
    await expect(member.getByRole('checkbox', { name: /Reduce page transitions/ })).toBeChecked();
    expect(await api(member, 'GET', '/settings')).toEqual({ theme: 'dark', reduceMotion: true, showNotificationBadge: false });
    await login(device, email, password); await device.goto('/dashboard/expert/settings');
    await expect(device.getByLabel('Theme', { exact: true })).toHaveValue('dark');
    await expect(device.locator('html')).toHaveClass(/dark/);
    expect((await api(page, 'GET', '/settings')).theme).toBe('system');

    await member.getByRole('button', { name: 'Switch to light mode' }).click();
    await expect(member.locator('html')).not.toHaveClass(/dark/);
    expect((await api(member, 'GET', '/settings')).theme).toBe('light');
    await member.getByLabel('Theme', { exact: true }).selectOption('system');
    await member.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await expect(member.getByText('Settings saved to your account.')).toBeVisible();
    await member.emulateMedia({ colorScheme: 'dark' }); await expect(member.locator('html')).toHaveClass(/dark/);
    await member.emulateMedia({ colorScheme: 'light' }); await expect(member.locator('html')).not.toHaveClass(/dark/);
    await member.route('**/api/settings', route => route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Synthetic preferences unavailable.' }) }) : route.continue());
    await member.getByLabel('Theme', { exact: true }).selectOption('dark');
    await member.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await expect(member.getByRole('alert')).toContainText('Synthetic preferences unavailable.');
    await expect(member.locator('html')).not.toHaveClass(/dark/);
    await member.unroute('**/api/settings');
    await member.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await expect(member.locator('html')).toHaveClass(/dark/);

    await member.getByLabel('Current password', { exact: true }).fill('wrong');
    await member.getByLabel('New password', { exact: true }).fill('Updated-settings-password-123');
    await member.getByLabel('Confirm new password', { exact: true }).fill('Different-settings-password-123');
    await member.getByRole('button', { name: 'Update password', exact: true }).click();
    await expect(member.getByText('New passwords do not match.')).toBeVisible();
    await member.getByLabel('Confirm new password', { exact: true }).fill('Updated-settings-password-123');
    await member.getByRole('button', { name: 'Update password', exact: true }).click();
    await expect(member.getByText('Current password is incorrect.')).toBeVisible();
    await member.getByLabel('Current password', { exact: true }).fill(password);
    await member.getByRole('button', { name: 'Update password', exact: true }).click();
    await expect(member).toHaveURL(/login\?passwordUpdated=1$/);
    await expect(member.getByText('Password updated. Sign in again with your new password.')).toBeVisible();
    expect((await device.request.get('/api/me')).status()).toBe(401);
    await login(member, email, 'Updated-settings-password-123');
    await member.goto('/dashboard/expert/settings');
    await expect(member.getByLabel('Theme', { exact: true })).toHaveValue('dark');
    await member.setViewportSize({ width: 390, height: 844 });
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/dashboard/client/settings');
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    expect((await api(page, 'GET', '/settings')).theme).toBe('dark');
    await page.reload();
    await expect(page.getByLabel('Theme', { exact: true })).toHaveValue('dark');
  } finally { await context.close(); await second.close(); }
});

test('AI chat accepts a full scenario without truncation and retries without duplicating history', async ({ page }) => {
  await login(page); const id = await preparedDraft(page);
  const before = await api(page, 'GET', `/drafts/${id}`);
  const feeField = before.template.fields.find(field => field.fieldKey === 'fee_amount');
  await api(page, 'PUT', `/drafts/${id}/values`, { values: [{ fieldId: feeField.id, value: '60000' }] });
  await page.goto(`/drafts/${id}/fill`);
  await page.evaluate(() => localStorage.setItem('saraldocs_ai_consent_v3', 'granted'));
  await page.reload();
  await page.getByRole('button', { name: 'Open AI intake assistant' }).click();
  await page.getByRole('button', { name: 'Expand chatbox', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Type your drafting question or agreement details' });
  const oversized = 'x'.repeat(8001);
  await input.fill(oversized); await expect(input).toHaveValue(oversized);
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeDisabled();
  await expect(page.getByText(/Your text has been kept in full/)).toBeVisible();
  const message = ('The fee is INR 80000. ' + 'The project includes a responsive website and two revision rounds. '.repeat(25)).trim();
  await input.fill(message); await expect(input).toHaveValue(message);
  const requests = [];
  await page.route('**/api/ai/intake-chat', async route => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ code: 'invalid_provider_response', error: 'Intake unavailable.' }) });
    else await route.continue();
  });
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('The model could not produce supported suggestions.');
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Confirm and save value' })).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[0].message).toBe(message); expect(requests[1].message).toBe(message);
  expect(requests[0].history).toEqual([]); expect(requests[1].history).toEqual([]);
  await expect(page.getByText(message, { exact: true })).toHaveCount(1);
  await expect(page.locator('[name="fee_amount"]')).toHaveValue('60000');
  // Existing answers remain unchanged until explicit confirmation.
  await page.getByRole('button', { name: 'Confirm and save value' }).click();
  await expect(page.locator('[name="fee_amount"]')).toHaveValue('80000');
});

test('preview clause explanations support cited sections, show retry errors and preserve draft answers', async ({ page }) => {
  await login(page); const id = await preparedDraft(page);
  const before = await api(page, 'GET', `/drafts/${id}`);
  await page.goto(`/drafts/${id}/preview`);
  await page.evaluate(() => localStorage.setItem('saraldocs_ai_consent_v3', 'granted'));
  await page.reload();
  const sent = [];
  await page.route('**/api/ai/explain-clause', async route => {
    sent.push(route.request().postDataJSON());
    if (sent.length === 1) await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ code: 'invalid_provider_response', error: 'Unavailable.' }) });
    else await route.continue();
  });
  const buttons = page.getByRole('button', { name: /^Explain clause .* in plain language$/ });
  await buttons.first().click();
  const panel = page.getByRole('dialog', { name: 'Clause Breakdown' });
  await expect(panel.getByText('Could not load explanation', { exact: true })).toBeVisible();
  await expect(panel.getByText(/could not be verified against this clause’s sources/)).toBeVisible();
  await expect(panel.getByText('AI-generated', { exact: true })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(panel.getByRole('heading', { name: 'Sources cited for this explanation' })).toBeVisible();
  await expect(panel.getByText(/supplied Section 10 source/)).toBeVisible();
  await expect(panel.getByText('AI-generated', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await buttons.nth(1).click();
  await expect(panel.getByRole('heading', { name: 'Practical effect' })).toBeVisible();
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  const after = await api(page, 'GET', `/drafts/${id}`);
  expect(after.values).toEqual(before.values); expect(after.status).toBe(before.status);
  expect(sent).toHaveLength(3);
  expect(sent[0]).toEqual({ clauseId: sent[0].clauseId, draftId: id, consent: true });
  expect(sent[1].clauseId).toBe(sent[0].clauseId); expect(sent[2].clauseId).not.toBe(sent[0].clauseId);
});

test('unified expert dashboard handles consultations, specifically assigned reviews, approvals and legacy URLs', async ({ page, browser }) => {
  page.setDefaultTimeout(10000);
  await login(page); const id=await preparedDraft(page);
  const directory=await api(page,'GET','/experts');
  const expert=directory.find(person=>person.name==='Synthetic Expert');
  expect(expert).toBeTruthy(); expect(expert.reviewerId).toBeTruthy();
  await page.goto(`/drafts/${id}/consult`);
  await page.getByRole('textbox',{name:'Your question',exact:true}).fill('Please examine the payment timeline for this synthetic project.');
  await page.getByLabel('Choose an available expert',{exact:true}).selectOption(String(expert.id));
  await page.getByRole('button',{name:'Send question',exact:true}).click();
  await expect(page.getByText('Your question is recorded.')).toBeVisible();
  const context=await browser.newContext();const reviewer=await context.newPage();
  const adminContext=await browser.newContext();const admin=await adminContext.newPage();
  try {
    await login(reviewer,'student@synthetic.invalid','Synthetic-password-123');
    await expect(reviewer).toHaveURL(/dashboard\/expert$/);
    await reviewer.goto(`/drafts/${id}/preview`);
    await expect(reviewer.getByRole('heading',{name:'Draft unavailable for this account',exact:true})).toBeVisible();
    await expect(reviewer.getByText(/You are signed in as student@synthetic.invalid/)).toBeVisible();
    await expect(reviewer.getByRole('button',{name:'Try again',exact:true})).toHaveCount(0);
    await expect(reviewer.getByRole('link',{name:'Dashboard',exact:true})).toHaveAttribute('href','/dashboard/expert');
    await expect(reviewer.getByRole('link',{name:'My Profile',exact:true})).toHaveAttribute('href','/dashboard/expert/profile');
    expect((await reviewer.request.get(`/api/drafts/${id}`)).status()).toBe(404);
    await reviewer.getByRole('link',{name:'Back to my dashboard',exact:true}).click();
    await expect(reviewer).toHaveURL(/dashboard\/expert$/);
    await reviewer.goto('/dashboard/student/settings');
    await expect(reviewer).toHaveURL(/dashboard\/expert\/settings$/);
    await reviewer.getByRole('link',{name:'Consultations',exact:true}).click();
    await expect(reviewer.getByText('Please examine the payment timeline for this synthetic project.',{exact:true})).toBeVisible();
    await reviewer.getByLabel('Your reply',{exact:true}).fill('Synthetic expert response: confirm the agreed invoice date and payment window.');
    await reviewer.getByRole('button',{name:'Send reply',exact:true}).click();
    await expect(reviewer.getByText('Synthetic expert response: confirm the agreed invoice date and payment window.',{exact:true})).toBeVisible();
    await page.goto('/consultations');
    await expect(page.getByText('Synthetic expert response: confirm the agreed invoice date and payment window.',{exact:true})).toBeVisible();
    await api(page,'POST',`/drafts/${id}/generate`,{});
    await page.goto(`/drafts/${id}/request-review?version=1`);
    await page.getByRole('combobox',{name:'Reviewer',exact:true}).selectOption(expert.reviewerId);
    await page.getByLabel('What should the reviewer examine?').fill('Check the agreed payment and project scope.');
    await page.getByRole('button',{name:'Submit review request',exact:true}).click();
    await expect(page).toHaveURL(/reviews\//);
    const requestId=page.url().split('/').at(-1);
    await reviewer.goto(`/reviews/${requestId}`);
    await reviewer.getByRole('button',{name:'Accept assignment',exact:true}).click();
    await expect(reviewer.getByRole('heading',{name:/Saved AI observations/})).toBeVisible();
    await login(admin,'admin@saraldocs.in');
    const template=await api(admin,'POST','/admin/templates/1/new-version',{});
    await api(admin,'POST',`/admin/templates/${template.templateId}/submit-review`,{});
    await reviewer.goto(`/legal-review/studio/templates/${template.templateId}`);
    await reviewer.getByLabel('Review comments',{exact:true}).fill('Synthetic verified expert approval.');
    await reviewer.getByRole('button',{name:'Approve submitted template',exact:true}).click();
    await expect(reviewer.getByText(/APPROVED ·/).first()).toBeVisible();
    await reviewer.goto('/dashboard/expert');
    await reviewer.getByRole('button',{name:'Open profile menu'}).click();
    await expect(reviewer.getByText('Law student',{exact:true})).toHaveCount(0);
    const roleOptions=await reviewer.getByRole('link',{name:/Expert/}).count();expect(roleOptions).toBeGreaterThan(0);
  } finally {await context.close();await adminContext.close();}
});
