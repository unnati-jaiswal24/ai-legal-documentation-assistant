import{test,expect}from'@playwright/test';
import{writeFile,mkdir}from'node:fs/promises';
const origin='http://127.0.0.1:4181';
async function login(page,email='aarav.mehta@example.in',password='password123'){await page.goto('/login');await page.locator('#login-email').fill(email);await page.locator('#login-password').fill(password);await page.locator('form').getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/workspace|dashboard/);}
async function api(page,method,path,data){const response=await page.request.fetch(`/api${path}`,{method,data,headers:{Origin:origin}});expect(response.ok(),await response.text()).toBeTruthy();return response.status()===204?null:response.json();}
async function confirmSharing(page){const dialog=page.getByRole('dialog',{name:'Before you share',exact:true});await expect(dialog).toBeVisible();for(const box of await dialog.getByRole('checkbox').all())await box.check();await dialog.getByRole('button',{name:/^(Send to expert|Download agreement|Invite replacement)$/}).click();}
async function preparedDraft(page){const d=await api(page,'POST','/drafts',{templateId:1});const detail=await api(page,'GET',`/drafts/${d.id}`);const vals={effective_date:'2026-11-18',client_name:'Synthetic Client',freelancer_name:'Synthetic Freelancer',fee_amount:'80000',payment_days:'30',notice_days:'14',scope_description:'Synthetic project',deliverables:'Synthetic output',governing_law:'Maharashtra',arbitration_city:'Pune'};await api(page,'PUT',`/drafts/${d.id}/values`,{values:detail.template.fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.id,value:vals[f.fieldKey]}))});return d.id;}
test('signup, manual answers, explicit AI confirmation, generation and immutable download',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/auth?tab=signup');
 const email=`e2e-${Date.now()}@synthetic.invalid`;await page.locator('#signup-name').fill('Synthetic Account');await page.locator('#signup-email').fill(email);await page.locator('#signup-password').fill('Synthetic-password-123');await page.locator('form').getByRole('button',{name:'Create account',exact:true}).click();await expect(page).toHaveURL(/workspace|dashboard/);await page.goto('/documents/new');await page.getByRole('button',{name:'Use this template',exact:true}).first().click();await expect(page).toHaveURL(/documents\/.*\/questions/);const id=page.url().split('/')[4];
 const detail=await api(page,'GET',`/drafts/${id}`);const vals={effective_date:'2026-11-18',client_name:'Synthetic Client',freelancer_name:'Synthetic Freelancer',payment_days:'30',notice_days:'14',scope_description:'Synthetic project',deliverables:'Synthetic output',governing_law:'Maharashtra',arbitration_city:'Pune'};
 for(const f of detail.template.fields)if(Object.hasOwn(vals,f.fieldKey))await page.locator(`[name="${f.fieldKey}"]`).fill(vals[f.fieldKey]);await page.getByRole('button',{name:/Save progress/}).click();
 await api(page,'POST','/ai/intake-chat',{draftId:id,message:'The fee is INR 80000',history:[],consent:true,consentVersion:'ai-consent:v4'});await page.reload();await page.getByRole('button',{name:'Confirm and save value'}).click();await expect(page.locator('[name="fee_amount"]')).toHaveValue('80000');
 await page.goto(`/drafts/${id}/preview`);await page.getByRole('button',{name:'Generate agreement'}).click();await expect(page).toHaveURL(/documents$/);await page.getByRole('button',{name:'View saved version'}).click();await expect(page.getByText('Synthetic Client',{exact:false}).last()).toBeVisible();
 const saved=await api(page,'GET',`/drafts/${id}/documents/1`);const fee=detail.template.fields.find(f=>f.fieldKey==='fee_amount');await api(page,'PUT',`/drafts/${id}/values`,{values:[{fieldId:fee.id,value:'90000'}]});const text=await page.request.get(`/api/drafts/${id}/download/1/txt`);expect(await text.text()).toContain('80000');expect((await api(page,'GET',`/drafts/${id}/documents/1`)).contentHash).toBe(saved.contentHash);expect(await page.evaluate(()=>localStorage.getItem('token'))).toBeNull();expect(errors).toEqual([]);
});
test('saved pre-review, student annotations and feedback, completion and owner result',async({page,browser})=>{
 await login(page);const id=await preparedDraft(page);await api(page,'POST',`/drafts/${id}/generate`,{});await page.goto(`/drafts/${id}/documents`);await page.getByRole('button',{name:'View saved version'}).click();await page.getByLabel(/I agree to send a redacted copy/).check();await page.getByRole('button',{name:'Check my agreement',exact:true}).click();await page.getByText('Work and deliverables',{exact:true}).click();await expect(page.getByText('Review the saved project scope.',{exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Request expert review',exact:true}).click();await page.getByLabel('What should the reviewer examine?').fill('Please review the saved scope and payment.');await page.getByRole('button',{name:'Submit review request'}).click();await confirmSharing(page);await expect(page).toHaveURL(/reviews\//);const reviewUrl=page.url();
 const context=await browser.newContext();const student=await context.newPage();await login(student,'student@synthetic.invalid','Synthetic-password-123');await student.goto('/reviews');await student.getByRole('button',{name:'Accept assignment'}).click();await expect(student).toHaveURL(/dashboard\/expert\/active-reviews$/);await student.goto('/dashboard/expert/review-requests');await expect(student.getByText('No pending review requests.',{exact:true})).toBeVisible();await expect(student.getByRole('link',{name:'Open review',exact:true})).toHaveCount(0);await student.goto('/dashboard/expert/active-reviews');await student.getByRole('link',{name:'Open review'}).first().click();await expect(student.getByRole('heading',{name:/Saved AI observations/})).toBeVisible();
 await student.getByLabel('Comment',{exact:true}).first().fill('Check this scope detail with the client.');await student.getByRole('button',{name:'Save annotation'}).first().click();await expect(student.getByText('COMMENT: Check this scope detail with the client.')).toBeVisible();await student.getByRole('button',{name:'Save AI feedback'}).click();await expect(student.getByText('Feedback on scope-note: ACCEPTED')).toBeVisible();
 await student.getByLabel('Summary',{exact:true}).fill('Educational review complete; verify the scope with counsel.');await student.getByLabel('Review outcome',{exact:true}).selectOption('REVIEWED');await student.getByRole('button',{name:'Complete review',exact:true}).click();await expect(student.getByRole('heading',{name:/Review summary/})).toBeVisible();await student.screenshot({path:'/tmp/saraldocs-human-review.png',fullPage:true});await page.goto(reviewUrl);await expect(page.getByText('Educational review complete; verify the scope with counsel.')).toBeVisible();await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'/tmp/saraldocs-review-mobile.png',fullPage:true});await student.getByRole('link',{name:'Back to completed reviews',exact:true}).click();await expect(student.getByRole('link',{name:'Open review',exact:true})).toHaveAttribute('href',new URL(reviewUrl).pathname);await student.goto('/dashboard/expert/active-reviews');await expect(student.getByText('No active reviews. Accepted requests will appear here.',{exact:true})).toBeVisible();await expect(student.getByRole('link',{name:'Open review',exact:true})).toHaveCount(0);await context.close();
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
  const connections=page.getByRole('region',{name:'Dashboard connections',exact:true});
  await expect(connections.getByRole('button')).toHaveCount(2);await expect(connections.getByText('Not checked yet',{exact:true})).toBeVisible();await connections.getByRole('button',{name:'Test AI connection',exact:true}).click();await expect(connections.getByText('Connected',{exact:true})).toBeVisible();await connections.getByRole('button',{name:'Refresh database',exact:true}).click();await expect(connections.getByText('Records up to date',{exact:true})).toBeVisible();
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
  await expect(page).toHaveURL(/dashboard\/admin\/users\?role=expert$/);
  await expect(page.getByRole('button',{name:'Experts',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('Synthetic Onboarded Reviewer', { exact: true })).toBeVisible();
  const client=before.users.find(user=>user.roles.includes('CLIENT'));
  await page.goto(`/dashboard/admin/clients?q=${encodeURIComponent(client.email)}`);
  await expect(page).toHaveURL(/dashboard\/admin\/users\?/);
  await expect(page.getByRole('button',{name:'Clients',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('row').filter({hasText:client.email})).toBeVisible();
  await expect(page.getByRole('link',{name:'Client Management',exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Expert Management',exact:true})).toHaveCount(0);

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

test('admin replaces user roles and confirms deletion while cancelled dialogs do not change accounts', async ({ page, browser }) => {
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
    await row.getByRole('button', { name: 'Change to admin', exact: true }).click();
    let dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Confirm role change' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect((await api(page, 'GET', '/dashboard')).users.find(u => u.id === account.user.id).roles).toEqual(['CLIENT']);
    await row.getByRole('button', { name: 'Change to expert', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('University', { exact: true }).fill('Synthetic University');
    await dialog.getByLabel('Degree', { exact: true }).fill('LLB');
    await dialog.getByLabel('Type the account email to confirm').fill(email);
    await dialog.getByRole('button', { name: 'Confirm role change', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row).toContainText('EXPERT');
    await page.getByRole('button',{name:'Experts',exact:true}).click();await expect(row).toContainText('Synthetic University');
    await page.getByRole('button',{name:'Clients',exact:true}).click();await expect(row).toHaveCount(0);
    await page.getByRole('button',{name:'Admins',exact:true}).click();await expect(row).toHaveCount(0);
    await page.getByRole('button',{name:'All users',exact:true}).click();await expect(row).toBeVisible();
    expect((await member.request.get('/api/me')).status()).toBe(401);
    await login(member, email, 'Synthetic-password-123');
    await expect(member).toHaveURL(/dashboard\/expert$/);
    await member.goto('/dashboard/client/documents');
    await expect(member).toHaveURL(/dashboard\/expert$/);

    await row.getByRole('button', { name: 'Change to admin', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Type the account email to confirm').fill(email);
    await dialog.getByRole('button', { name: 'Confirm role change', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row).toContainText('ADMIN');
    const promoted = (await api(page, 'GET', '/dashboard')).users.find(u => u.id === account.user.id);
    expect(promoted.roles).toEqual(['ADMIN']);
    await page.getByRole('button',{name:'Experts',exact:true}).click();await expect(row).toHaveCount(0);
    await page.getByRole('button',{name:'All users',exact:true}).click();
    await login(member, email, 'Synthetic-password-123');
    await expect(member).toHaveURL(/dashboard\/admin$/);
    await member.goto('/dashboard/client/documents');
    await expect(member).toHaveURL(/dashboard\/admin$/);
    await member.goto('/dashboard/expert/review-requests');
    await expect(member).toHaveURL(/dashboard\/admin$/);
    await row.getByRole('button', {name:'Change to client',exact:true}).click();
    dialog=page.getByRole('dialog');
    await dialog.getByLabel('Type the account email to confirm').fill(email);
    await dialog.getByRole('button',{name:'Confirm role change',exact:true}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await api(page,'GET','/dashboard')).users.find(u=>u.id===account.user.id).roles).toEqual(['CLIENT']);
    await login(member,email,'Synthetic-password-123');
    await expect(member).toHaveURL(/\/(?:workspace|dashboard\/client)$/);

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
    await expect(page.getByRole('row').filter({ hasText: 'admin@saraldocs.in' }).getByRole('button', { name: 'Change to expert' })).toBeDisabled();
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
    await member.route('**/api/notifications?limit=30', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({items:[{ id: 'synthetic-notification', title: 'Synthetic update', message: 'An unread update.', read: false, createdAt: new Date().toISOString() }],unreadCount:1,nextCursor:null}) }));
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
    await expect(page).toHaveURL(/dashboard\/admin$/);
    await page.goto('/dashboard/admin/settings');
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
  await page.evaluate(() => localStorage.setItem('saraldocs_ai_consent_v4', 'granted'));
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

test('intake confirms new names once and prompts again only for an actual correction',async({page})=>{
  await login(page);
  const created=await api(page,'POST','/drafts',{templateId:1});
  await page.goto(`/drafts/${created.id}/fill`);
  await page.evaluate(()=>localStorage.setItem('saraldocs_ai_consent_v4','granted'));
  await page.reload();
  await page.getByRole('button',{name:'Open AI intake assistant'}).click();
  await page.getByRole('button',{name:'Expand chatbox',exact:true}).click();
  const input=page.getByRole('textbox',{name:'Type your drafting question or agreement details'});
  const suggestions=page.locator('#ai-field-suggestions');
  const send=async message=>{await input.fill(message);await page.getByRole('button',{name:'Send message',exact:true}).click();};
  await send('Client name: Rochona');
  await expect(suggestions.getByRole('heading',{name:'Client / Company Name',exact:true})).toBeVisible();
  await suggestions.getByRole('button',{name:'Confirm and save value',exact:true}).click();
  await expect(page.locator('[name="client_name"]')).toHaveValue('Rochona');
  await expect(suggestions).toHaveCount(0);
  await send('Freelancer name: Synthetic Freelancer');
  await expect(suggestions.getByRole('button',{name:'Confirm and save value',exact:true})).toHaveCount(1);
  await expect(suggestions.getByRole('heading',{name:'Client / Company Name',exact:true})).toHaveCount(0);
  await suggestions.getByRole('button',{name:'Confirm and save value',exact:true}).click();
  await expect(page.locator('[name="freelancer_name"]')).toHaveValue('Synthetic Freelancer');
  await expect(suggestions).toHaveCount(0);
  await send('Client name: Asha');
  await expect(suggestions.getByRole('button',{name:'Confirm and save value',exact:true})).toHaveCount(1);
  await expect(suggestions.getByText('Asha',{exact:true})).toBeVisible();
  await expect(page.locator('[name="client_name"]')).toHaveValue('Rochona');
  await suggestions.getByRole('button',{name:'Confirm and save value',exact:true}).click();
  await expect(page.locator('[name="client_name"]')).toHaveValue('Asha');
  await page.reload();await expect(suggestions).toHaveCount(0);
});

test('preview clause explanations support cited sections, show retry errors and preserve draft answers', async ({ page }) => {
  await login(page); const id = await preparedDraft(page);
  const before = await api(page, 'GET', `/drafts/${id}`);
  await page.goto(`/drafts/${id}/preview`);
  await page.evaluate(() => localStorage.setItem('saraldocs_ai_consent_v4', 'granted'));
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
  await page.goto(`/drafts/${id}/consult`);await expect(page.getByRole('heading',{name:'Start with a saved agreement review',exact:true})).toBeVisible();
  await api(page,'POST',`/drafts/${id}/generate`,{});
  const requested=await api(page,'POST','/review-requests',{draftId:id,versionNo:1,reviewerId:expert.reviewerId,description:'Check the agreed payment and project scope.'});
  const requestId=requested.id;
  const context=await browser.newContext();const reviewer=await context.newPage();
  const adminContext=await browser.newContext();const admin=await adminContext.newPage();
  try {
    await login(reviewer,'student@synthetic.invalid','Synthetic-password-123');
    await expect(reviewer).toHaveURL(/dashboard\/expert$/);
    await reviewer.goto(`/drafts/${id}/preview`);
    await expect(reviewer.getByRole('heading',{name:'draft unavailable',exact:true})).toBeVisible();
    await expect(reviewer.getByText('you are not yet authorised to view this',{exact:true})).toBeVisible();
    await expect(reviewer.getByRole('button',{name:'Try again',exact:true})).toHaveCount(0);
    await expect(reviewer.getByRole('link',{name:'Dashboard',exact:true})).toHaveAttribute('href','/dashboard/expert');
    await expect(reviewer.getByRole('link',{name:'My Profile',exact:true})).toHaveAttribute('href','/dashboard/expert/profile');
    expect((await reviewer.request.get(`/api/drafts/${id}`)).status()).toBe(404);
    await reviewer.getByRole('link',{name:'Back to my dashboard',exact:true}).click();
    await expect(reviewer).toHaveURL(/dashboard\/expert$/);
    await reviewer.goto('/dashboard/student/settings');
    await expect(reviewer).toHaveURL(/dashboard\/expert\/settings$/);
    await reviewer.goto(`/reviews/${requestId}`);await reviewer.getByRole('button',{name:'Accept assignment',exact:true}).click();await expect(reviewer.getByRole('button',{name:'Accept assignment',exact:true})).toHaveCount(0);
    await api(page,'POST','/consultations',{draftId:id,query:'Please examine the payment timeline for this synthetic project.'});
    await reviewer.getByRole('link',{name:'Consultations',exact:true}).click();
    await expect(reviewer.getByText('Please examine the payment timeline for this synthetic project.',{exact:true})).toBeVisible();
    await reviewer.getByLabel('Your reply',{exact:true}).fill('Synthetic expert response: confirm the agreed invoice date and payment window.');
    await reviewer.getByRole('button',{name:'Send reply',exact:true}).click();
    await expect(reviewer.getByText('Synthetic expert response: confirm the agreed invoice date and payment window.',{exact:true})).toBeVisible();
    await page.goto('/consultations');
    await expect(page.getByText('Synthetic expert response: confirm the agreed invoice date and payment window.',{exact:true})).toBeVisible();
    await reviewer.goto(`/reviews/${requestId}`);
    await expect(reviewer.getByText('Aarav Mehta',{exact:true})).toBeVisible();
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

test('saved agreement checks support inline edits, new immutable versions and a readable document preview', async ({ page }) => {
  page.setDefaultTimeout(10000);
  await login(page); const id = await preparedDraft(page);
  await api(page, 'POST', `/drafts/${id}/generate`, {});
  const original = await api(page, 'GET', `/drafts/${id}/documents/1`);
  await page.goto(`/drafts/${id}/documents`);
  await page.getByRole('button', { name: 'View saved version', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Check my agreement', exact: true })).toBeDisabled();
  await page.getByLabel(/I agree to send a redacted copy/).check();
  await page.getByRole('button', { name: 'Check my agreement', exact: true }).click();
  await expect(page.getByRole('heading', { name: '1 point to look at', exact: true })).toBeVisible();
  await page.getByText('Work and deliverables', { exact: true }).click();
  await page.screenshot({path:'/tmp/saraldocs-review-redesign-findings.png',fullPage:true});
  await page.getByRole('button', { name: 'Update agreement details', exact: true }).click();
  await page.locator('[name="fee_amount"]').fill('95000');
  await page.route(`**/api/drafts/${id}/values`, route => route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic save unavailable'})}));
  await page.getByRole('button', { name: 'Save changes only', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Synthetic save unavailable');
  expect((await api(page,'GET',`/drafts/${id}/documents`)).length).toBe(1);
  await page.unroute(`**/api/drafts/${id}/values`);
  await page.getByRole('button', { name: 'Save changes only', exact: true }).click();
  await expect(page.getByText('Your changes are saved to the working draft. The saved document below is unchanged.', {exact:true})).toBeVisible();
  expect((await api(page,'GET',`/drafts/${id}/documents/1`)).contentHash).toBe(original.contentHash);
  await page.getByRole('button',{name:'Close editor',exact:true}).click();
  await expect(page.getByRole('button',{name:'Create updated version',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Request expert review',exact:true})).toHaveCount(0);
  const blocked=await page.request.post(`/api/review-requests`,{headers:{Origin:origin},data:{draftId:id,versionNo:1,description:'Review latest saved edits'}});
  expect(blocked.status()).toBe(409);expect((await blocked.json()).code).toBe('new_version_required');
  await page.goto(`/drafts/${id}/request-review?version=1`);
  await expect(page.getByRole('heading',{name:'Create an updated version first',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Submit review request',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Review changes & create a new version',exact:true}).click();
  await expect(page).toHaveURL(new RegExp(`/drafts/${id}/preview$`));
  await expect(page.getByRole('button',{name:'Generate agreement',exact:true})).toBeVisible();
  await page.goto(`/drafts/${id}/documents`);
  await page.getByRole('button',{name:'View saved version',exact:true}).click();
  await page.getByRole('button',{name:'Create updated version',exact:true}).click();
  await expect(page.locator('[name="fee_amount"]')).toHaveValue('95000');
  await page.route(`**/api/drafts/${id}/generate`, route => route.fulfill({status:422,contentType:'application/json',body:JSON.stringify({error:'Synthetic generation needs correction'})}));
  await page.getByRole('button', { name: 'Save & create new version', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Synthetic generation needs correction');
  expect((await api(page,'GET',`/drafts/${id}`)).values.some(row=>row.value==='95000')).toBeTruthy();
  await page.unroute(`**/api/drafts/${id}/generate`);
  await page.getByRole('button', { name: 'Save & create new version', exact: true }).click();
  await expect(page.getByText('Version 2 created. Your earlier versions are still available above.', {exact:true})).toBeVisible();
  const second=await api(page,'GET',`/drafts/${id}/documents/2`);
  expect(second.contentText).toContain('95000'); expect(second.contentHash).not.toBe(original.contentHash);
  expect((await api(page,'GET',`/drafts/${id}/documents/1`)).contentHash).toBe(original.contentHash);
  const paper=page.getByRole('article',{name:'Agreement version 2',exact:true});
  await expect(paper).toContainText('Synthetic Client'); await expect(paper).toContainText('Signed and delivered');
  expect(await paper.innerText()).not.toMatch(/###|\*\*For the Client/);
  await expect(page.getByRole('button',{name:'Check my agreement',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Edit agreement',exact:true}).click();
  await page.getByText('Edit clause wording (optional)',{exact:true}).click();
  const clause=second.contentJson.clauses.find(clause=>clause.clauseCode==='PAYMENT') || second.contentJson.clauses[0];
  await page.getByLabel(clause.title,{exact:true}).fill(clause.legalText+' Synthetic additional wording approved by both parties.');
  await page.getByRole('button',{name:'Save & create new version',exact:true}).click();
  await expect(page.getByText('Version 3 created. Your earlier versions are still available above.',{exact:true})).toBeVisible();
  await expect(page.getByRole('article',{name:'Agreement version 3',exact:true})).toContainText('Synthetic additional wording approved by both parties.');
  await page.screenshot({path:'/tmp/saraldocs-review-redesign-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'/tmp/saraldocs-review-redesign-mobile.png',fullPage:true});
  await api(page,'PUT','/settings',{theme:'dark'});
  await page.reload(); await page.getByRole('button',{name:'View saved version',exact:true}).first().click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.screenshot({path:'/tmp/saraldocs-review-redesign-mobile-dark.png',fullPage:true});
  await page.setViewportSize({width:1280,height:900});
  await page.screenshot({path:'/tmp/saraldocs-review-redesign-desktop-dark.png',fullPage:true});
  await page.getByRole('button',{name:'View saved version',exact:true}).last().click();
  await expect(page.getByRole('button',{name:'Open latest version',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Request expert review',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Open latest version',exact:true}).click();
  const nextSteps=page.getByRole('region',{name:'Next steps for this agreement',exact:true});
  await expect(nextSteps.getByRole('link',{name:'Request expert review',exact:true})).toHaveAttribute('href',`/drafts/${id}/request-review?version=3`);
  await expect(nextSteps.getByRole('button',{name:'Download version 3 (PDF)',exact:true})).not.toBeVisible();
  await nextSteps.getByText('Prefer to download without expert review?',{exact:true}).click();
  await expect(nextSteps.getByRole('button',{name:'Download version 3 (PDF)',exact:true})).toBeVisible();
  await nextSteps.getByRole('link',{name:'Request expert review',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Request expert review',exact:true})).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/drafts/${id}/request-review\\?version=3$`));
  await page.getByLabel('What should the reviewer examine?').fill('Synthetic request to check editing locks.');
  await page.getByRole('button',{name:'Submit review request',exact:true}).click();await confirmSharing(page);
  await expect(page).toHaveURL(/reviews\//);
  await page.goto(`/drafts/${id}/documents`);
  await page.reload(); await page.getByRole('button',{name:'View saved version',exact:true}).first().click();
  await page.getByRole('button',{name:'Edit agreement',exact:true}).click();
  await expect(page.getByText(/This draft is locked while under review/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Save & create new version',exact:true})).toHaveCount(0);
});

test('sharing checklist gates each download and expert submission, resets on cancel and preserves form input', async ({page}) => {
  page.setDefaultTimeout(10000);
  await login(page);const id=await preparedDraft(page);await api(page,'POST',`/drafts/${id}/generate`,{});
  let downloads=0,requests=0,questions=0;
  page.on('request',request=>{if(request.url().includes(`/drafts/${id}/download/`))downloads++;if(request.method()==='POST'&&request.url().endsWith('/api/review-requests'))requests++;if(request.method()==='POST'&&request.url().endsWith('/api/consultations'))questions++;});
  await page.goto(`/drafts/${id}/documents`);
  await expect(page.getByRole('heading',{name:'Before you share',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Download',exact:true}).click();
  let dialog=page.getByRole('dialog',{name:'Before you share',exact:true});
  const continueDownload=dialog.getByRole('button',{name:'Download agreement',exact:true});
  await expect(continueDownload).toBeDisabled();expect(downloads).toBe(0);
  const boxes=dialog.getByRole('checkbox');await expect(boxes).toHaveCount(4);
  for(let index=0;index<3;index++)await boxes.nth(index).check();
  await expect(continueDownload).toBeDisabled();expect(downloads).toBe(0);
  await boxes.nth(3).check();await expect(continueDownload).toBeEnabled();
  await boxes.nth(0).uncheck();await expect(continueDownload).toBeDisabled();
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);expect(downloads).toBe(0);
  await page.getByRole('button',{name:'Download',exact:true}).click();
  await expect(dialog.getByRole('checkbox',{checked:true})).toHaveCount(0);
  const downloadPromise=page.waitForEvent('download');await confirmSharing(page);const download=await downloadPromise;
  expect(download.suggestedFilename()).toBe('agreement-version-1.pdf');expect(downloads).toBe(1);
  await page.getByRole('button',{name:'View saved version',exact:true}).click();
  await page.getByText('Prefer to download without expert review?',{exact:true}).click();
  await page.getByRole('button',{name:'Download version 1 (PDF)',exact:true}).click();
  await expect(dialog.getByRole('checkbox',{checked:true})).toHaveCount(0);await expect(continueDownload).toBeDisabled();
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();expect(downloads).toBe(1);
  await page.goto(`/drafts/${id}/request-review?version=1`);
  await page.getByLabel('What should the reviewer examine?').fill('Please examine the payment timeline.');
  await page.getByRole('button',{name:'Submit review request',exact:true}).click();
  await expect(dialog.getByRole('button',{name:'Send to expert',exact:true})).toBeDisabled();expect(requests).toBe(0);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(page.getByLabel('What should the reviewer examine?')).toHaveValue('Please examine the payment timeline.');
  await page.getByRole('button',{name:'Submit review request',exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
  await page.screenshot({path:'/tmp/saraldocs-share-checklist-mobile.png',fullPage:true});
  await confirmSharing(page);await expect(page).toHaveURL(/reviews\//);expect(requests).toBe(1);
  await page.goto(`/drafts/${id}/consult`);
  await expect(page.getByRole('heading',{name:'Start with a saved agreement review',exact:true})).toBeVisible();expect(questions).toBe(0);

});

test('dashboard and document workflows keep the same role sidebar, header and collapse state', async ({page,browser}) => {
  page.setDefaultTimeout(10000);
  async function menu(tab) {
    const nav=tab.getByRole('navigation',{name:/dashboard navigation$/});await expect(nav).toBeVisible();
    return nav.getByRole('link').evaluateAll(links=>links.map(link=>({label:link.getAttribute('aria-label'),href:link.getAttribute('href')})));
  }
  await login(page);const id=await preparedDraft(page);await api(page,'POST',`/drafts/${id}/generate`,{});
  const original=await menu(page);
  for(const path of [`/drafts/${id}/documents`,'/reviews',`/drafts/${id}/request-review?version=1`,'/consultations','/experts','/settings']) {
    await page.goto(path);expect(await menu(page)).toEqual(original);
    await expect(page.getByRole('button',{name:'Open profile menu',exact:true})).toBeVisible();
    await expect(page.getByRole('complementary')).toHaveCount(1);
  }
  await page.goto('/dashboard/client/review-history');expect(await menu(page)).toEqual(original);
  await expect(page.getByRole('navigation',{name:'Client dashboard navigation'}).getByRole('link',{name:'Reviews',exact:true})).toHaveAttribute('aria-current','page');
  await page.goto(`/drafts/${id}/documents`);
  await expect(page.getByRole('navigation',{name:'Client dashboard navigation'}).getByRole('link',{name:'My Documents',exact:true})).toHaveAttribute('aria-current','page');
  await page.getByRole('button',{name:'Collapse sidebar',exact:true}).click();
  await page.getByRole('link',{name:'Reviews',exact:true}).click();
  await expect(page.getByRole('button',{name:'Expand sidebar',exact:true})).toBeVisible();
  await page.goto(`/reviews`);await expect(page.getByRole('button',{name:'Expand sidebar',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Expand sidebar',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Client dashboard navigation'}).getByRole('link',{name:'Reviews',exact:true})).toHaveAttribute('aria-current','page');
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Open dashboard navigation',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Client dashboard navigation'})).toBeVisible();
  await page.getByRole('link',{name:'My Documents',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Client dashboard navigation'})).not.toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const context=await browser.newContext();const expert=await context.newPage();
  try {
    await login(expert,'student@synthetic.invalid','Synthetic-password-123');const expertMenu=await menu(expert);
    await expert.getByRole('link',{name:'Review Requests',exact:true}).click();
    await expert.goto('/reviews');expect(await menu(expert)).toEqual(expertMenu);
    await expert.getByRole('link',{name:'Template & Clause Approvals',exact:true}).click();
    await expect(expert).toHaveURL(/legal-review\/studio$/);expect(await menu(expert)).toEqual(expertMenu);
    await expert.goto('/dashboard/expert');expect(await menu(expert)).toEqual(expertMenu);
    await expert.screenshot({path:'/tmp/saraldocs-unified-sidebar-expert.png',fullPage:true});
  } finally {await context.close();}
});

test('client Reviews combines current requests and history with persistent filters and legacy links',async({page})=>{
 await login(page);
 await page.route('**/api/review-requests',route=>route.request().method()==='GET'?route.fulfill({contentType:'application/json',body:JSON.stringify([{id:'active-test',documentTitle:'Active synthetic agreement',versionNo:1,status:'pending'},{id:'past-test',documentTitle:'Past synthetic agreement',versionNo:2,status:'completed'}])}):route.continue());
 await page.goto('/dashboard/client/review-requests');
 const nav=page.getByRole('navigation',{name:'Client dashboard navigation'});
 await expect(nav.getByRole('link',{name:'Reviews',exact:true})).toHaveCount(1);
 await expect(nav.getByRole('link',{name:/^Review (Requests|History)$/})).toHaveCount(0);
 await expect(page.getByText(/Active synthetic agreement/)).toBeVisible();await expect(page.getByText(/Past synthetic agreement/)).toBeVisible();
 await page.getByRole('button',{name:'Active',exact:true}).click();
 await expect(page.getByText(/Active synthetic agreement/)).toBeVisible();await expect(page.getByText(/Past synthetic agreement/)).toHaveCount(0);
 await page.getByRole('button',{name:'Past reviews',exact:true}).click();
 await expect(page.getByText(/Past synthetic agreement/)).toBeVisible();await expect(page.getByText(/Active synthetic agreement/)).toHaveCount(0);
 await page.reload();await expect(page.getByRole('button',{name:'Past reviews',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.goto('/dashboard/client/review-history');
 await expect(page.getByRole('button',{name:'Past reviews',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(nav.getByRole('link',{name:'Reviews',exact:true})).toHaveAttribute('aria-current','page');
 await page.getByRole('button',{name:'All reviews',exact:true}).click();
 await expect(page.getByText(/Active synthetic agreement/)).toBeVisible();await expect(page.getByText(/Past synthetic agreement/)).toBeVisible();
});

test('consultation chat supports conversation search, message bubbles, draft retention and mobile navigation',async({page})=>{
 page.setDefaultTimeout(10000);await login(page);const response=await api(page,'GET','/me'),user=response.user||response;
 const rows=[{id:901,draftId:'chat-draft-1',draftTitle:'Website agreement',status:'assigned',canReply:true,expert:{name:'Meera Expert'},createdAt:'2026-11-19T10:00:00Z',messages:[{id:501,senderId:user.id,senderName:user.fullName,text:'Please check the project scope.',sentAt:'2026-11-19T10:00:00Z'},{id:502,senderId:'expert-1',senderName:'Meera Expert',text:'Please confirm the deliverables.',sentAt:'2026-11-19T10:01:00Z'}]},{id:902,draftId:'chat-draft-2',draftTitle:'Design agreement',status:'assigned',canReply:false,expert:{name:'Nikhil Expert'},createdAt:'2026-11-18T10:00:00Z',messages:[{id:601,senderId:user.id,senderName:user.fullName,text:'Can you explain the notice period?',sentAt:'2026-11-18T10:00:00Z'}]}];
 await page.route('**/api/consultations',route=>route.fulfill({contentType:'application/json',body:JSON.stringify(rows)}));
 let fail=true;
 await page.route('**/api/consultations/901/messages',async route=>{if(fail)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic send failure. Your message is kept.'})});const message={id:503,senderId:user.id,senderName:user.fullName,text:route.request().postDataJSON().messageText,sentAt:'2026-11-19T10:02:00Z'};rows[0].messages.push(message);return route.fulfill({status:201,contentType:'application/json',body:JSON.stringify(message)});});
 await page.goto('/consultations');
 const log=page.getByRole('log',{name:'Conversation messages',exact:true});
 const workspace=page.getByRole('region',{name:'Consultation chat workspace',exact:true});
 const bounds=await workspace.boundingBox(),main=await page.getByRole('main').boundingBox();
 const viewport=page.viewportSize();expect(Math.abs(bounds.x-main.x)).toBeLessThan(2);expect(Math.abs(bounds.y-main.y)).toBeLessThan(2);expect(Math.abs(bounds.x+bounds.width-viewport.width)).toBeLessThan(2);expect(Math.abs(bounds.y+bounds.height-viewport.height)).toBeLessThan(2);

 await expect(log.getByText('Please check the project scope.',{exact:true})).toBeVisible();await expect(log.getByText('Please confirm the deliverables.',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Send reply',exact:true})).toBeDisabled();
 await page.getByLabel('Your reply',{exact:true}).fill('Unsent scope question');
 await page.getByRole('button',{name:/Open conversation with Nikhil Expert/}).click();
 await expect(page.getByText('This connection has ended. Previous messages remain available to the client.',{exact:true})).toBeVisible();await expect(page.getByLabel('Your reply',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Refresh conversations',exact:true}).click();await expect(page.getByRole('heading',{name:'Nikhil Expert',exact:true})).toBeVisible();
 await page.getByRole('button',{name:/Open conversation with Meera Expert/}).click();await expect(page.getByLabel('Your reply',{exact:true})).toHaveValue('Unsent scope question');
 await page.getByRole('button',{name:'Send reply',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Synthetic send failure');await expect(page.getByLabel('Your reply',{exact:true})).toHaveValue('Unsent scope question');
 fail=false;await page.getByLabel('Your reply',{exact:true}).press('Enter');
 await expect(log.getByText('Unsent scope question',{exact:true})).toHaveCount(1);await expect(page.getByLabel('Your reply',{exact:true})).toHaveValue('');
 await page.getByLabel('Search conversations',{exact:true}).fill('No such conversation');await expect(page.getByText('No matching conversations.',{exact:true})).toBeVisible();
 await page.getByLabel('Search conversations',{exact:true}).fill('');
 await page.screenshot({path:'/tmp/saraldocs-consultation-chat-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Back to conversations',exact:true}).click();
 await expect(page.getByLabel('Search conversations',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:/Open conversation with Meera Expert/}).click();
 await expect(page.getByLabel('Search conversations',{exact:true})).not.toBeVisible();await expect(page.getByLabel('Your reply',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const mobileBounds=await workspace.boundingBox();expect(Math.abs(mobileBounds.x)).toBeLessThan(2);expect(Math.abs(mobileBounds.width-390)).toBeLessThan(2);expect(Math.abs(mobileBounds.y+mobileBounds.height-844)).toBeLessThan(2);
 await page.screenshot({path:'/tmp/saraldocs-consultation-chat-mobile.png',fullPage:true});
 await api(page,'PUT','/settings',{theme:'dark'});await page.reload();await page.getByRole('button',{name:/Open conversation with Meera Expert/}).click();
 await expect(page.locator('html')).toHaveClass(/dark/);await page.screenshot({path:'/tmp/saraldocs-consultation-chat-mobile-dark.png',fullPage:true});
 await page.goto('/consultations?chat=999999999');await expect(page.getByText('This conversation is unavailable for this account. Choose another conversation below.',{exact:true})).toBeVisible();await expect(page.getByRole('log',{name:'Conversation messages',exact:true})).toHaveCount(0);
});

test('notifications connect expert feedback, client change responses and consultation replies for the correct accounts',async({page,browser})=>{
 test.setTimeout(90000);page.setDefaultTimeout(10000);await login(page);
 const id=await preparedDraft(page);await api(page,'POST',`/drafts/${id}/generate`,{});
 const expertInfo=(await api(page,'GET','/experts')).find(person=>person.name==='Synthetic Expert');
 const review=await api(page,'POST','/review-requests',{draftId:id,versionNo:1,reviewerId:expertInfo.reviewerId,description:'Please check this synthetic scope.'});
 const context=await browser.newContext();const expert=await context.newPage();expert.setDefaultTimeout(10000);
 async function notice(tab,type,href){let item;await expect.poll(async()=>{const result=await api(tab,'GET','/notifications?limit=50');item=result.items.find(item=>item.type===type&&item.href?.split('#')[0]===href);return Boolean(item);},{message:`${type} for ${href}`}).toBe(true);return item;}
 async function openNotice(tab,item){await tab.goto('/notifications');await tab.getByTestId(`notification-${item.id}`).getByRole('button',{name:'Open update',exact:true}).click();}
 try {
  await login(expert,'student@synthetic.invalid','Synthetic-password-123');
  const invite=await notice(expert,'REVIEW_REQUESTED',`/reviews/${review.id}`);await openNotice(expert,invite);
  await expect(expert).toHaveURL(new RegExp(`/reviews/${review.id}$`));
  expect((await api(expert,'GET','/notifications?limit=50')).items.find(item=>item.id===invite.id).read).toBe(true);
  await expert.getByRole('button',{name:'Accept assignment',exact:true}).click();await expect(expert.getByRole('button',{name:'Accept assignment',exact:true})).toHaveCount(0);
  await notice(page,'REVIEW_ACCEPTED',`/reviews/${review.id}`);
  await expert.getByLabel('Summary',{exact:true}).fill('Clarify the synthetic project deliverables.');await expert.getByLabel('Review outcome',{exact:true}).selectOption('CHANGES_REQUESTED');await expert.getByRole('button',{name:'Complete review',exact:true}).click();await expect(expert.getByRole('heading',{name:/Review summary/})).toBeVisible();
  const changes=await notice(page,'REVIEW_CHANGES_REQUESTED',`/reviews/${review.id}`);
  await page.goto('/dashboard/client/notifications');await expect(page.getByRole('heading',{name:'Notifications',exact:true})).toBeVisible();
  await page.getByTestId(`notification-${changes.id}`).getByRole('button',{name:'Open update',exact:true}).click();
  await expect(page.getByText('Clarify the synthetic project deliverables.',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Open document chat',exact:true}).last().click();
  const connection=(await api(page,'GET',`/drafts/${id}/collaboration`)).current,chatHref=`/consultations?chat=${connection.chatId}`;
  await page.getByLabel('Your reply',{exact:true}).fill('I clarified the scope. Which deliverable needs more detail?');await page.getByRole('button',{name:'Send reply',exact:true}).click();
  await expect(page.getByRole('log',{name:'Conversation messages',exact:true})).toContainText('I clarified the scope.');
  const response=await notice(expert,'CONSULTATION_CLIENT_REPLY',chatHref);await openNotice(expert,response);
  await expect(expert.getByRole('log',{name:'Conversation messages',exact:true})).toContainText('I clarified the scope.');
  await expert.getByLabel('Your reply',{exact:true}).fill('Please add the agreed number of pages.');await expert.getByRole('button',{name:'Send reply',exact:true}).click();await expect(expert.getByRole('log',{name:'Conversation messages',exact:true})).toContainText('Please add the agreed number of pages.');
  const clarification=await notice(page,'CONSULTATION_EXPERT_REPLY',chatHref);await openNotice(page,clarification);await expect(page.getByRole('log',{name:'Conversation messages',exact:true})).toContainText('Please add the agreed number of pages.');
  await expert.setViewportSize({width:390,height:844});await expert.goto(chatHref);
  await expert.getByLabel('Your reply',{exact:true}).fill('This is the agreed time to pay the invoice.');await expert.getByRole('button',{name:'Send reply',exact:true}).click();
  await expect(expert.getByRole('log',{name:'Conversation messages',exact:true})).toContainText('This is the agreed time to pay the invoice.');
  await page.goto(chatHref);await expect(page.getByRole('log',{name:'Conversation messages',exact:true})).toContainText('This is the agreed time to pay the invoice.');
  await page.goto('/notifications');await expect(page.getByLabel('Unread notifications',{exact:true})).toBeVisible();await page.screenshot({path:'/tmp/saraldocs-notifications-inbox.png',fullPage:true});
  await page.getByRole('button',{name:'Mark all as read',exact:true}).click();await expect(page.getByRole('button',{name:'Unread (0)',exact:true})).toBeVisible();await expect(page.getByLabel('Unread notifications',{exact:true})).toHaveCount(0);
  await page.reload();await expect(page.getByRole('button',{name:'Unread (0)',exact:true})).toBeVisible();
 }finally{await context.close();}
});

test('development sidebar notifications and navbar inbox open the same canonical page',async({page})=>{
 test.setTimeout(90000);await login(page);
 const {createServer}=await import('vite');
 const dev=await createServer({cacheDir:`/tmp/saraldocs-dev-notifications-${process.pid}`,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('/api')},server:{host:'127.0.0.1',port:4183,strictPort:true,proxy:{'/api':{target:origin,changeOrigin:true,configure(proxy){proxy.on('proxyReq',request=>request.setHeader('Origin',origin));}}}}});
 try {
  await dev.listen();const devOrigin='http://127.0.0.1:4183';
  for(const path of ['/dashboard/client/notifications','/notifications']) {
   await page.goto(`${devOrigin}${path}`);await expect(page).toHaveURL(`${devOrigin}/notifications`);
   await expect(page.getByRole('heading',{name:'Notifications',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Refresh',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Mark all as read',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'All',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:/^Unread \(\d+\)$/})).toBeVisible();
  }
  await page.getByRole('link',{name:'Notifications',exact:true}).click();await expect(page).toHaveURL(`${devOrigin}/notifications`);
  await page.getByRole('button',{name:'Notifications',exact:true}).click();
  await page.getByRole('link',{name:'View all notifications',exact:true}).click();await expect(page).toHaveURL(`${devOrigin}/notifications`);
  await expect(page.getByRole('button',{name:'All',exact:true})).toBeVisible();
  await page.screenshot({path:'/tmp/saraldocs-unified-notifications-dev.png',fullPage:true});
 }finally{await dev.close();}
});

test('experts can distinguish and search requests from different clients for the same agreement',async({page})=>{
 await login(page,'student@synthetic.invalid','Synthetic-password-123');
 await page.route('**/api/review-requests',route=>route.fulfill({contentType:'application/json',body:JSON.stringify([
  {id:'client-a-review',clientId:'client-a',clientName:'Ananya Client',documentTitle:'Freelance Service Agreement',versionNo:1,status:'pending',description:'Check the website project scope.',requestedAt:'2026-11-20T08:00:00Z',requestedCompletionAt:'2026-11-23T08:00:00Z'},
  {id:'client-b-review',clientId:'client-b',clientName:'Bruno Client',documentTitle:'Freelance Service Agreement',versionNo:1,status:'completed',outcome:'CHANGES_REQUESTED',description:'Check the payment terms.',requestedAt:'2026-11-19T08:00:00Z'},
  {id:'client-c-review',clientId:'client-c',clientName:'Charu Client',documentTitle:'Freelance Service Agreement',versionNo:2,status:'accepted',description:'Check the scope update.'},
  {id:'pool-review',documentTitle:'Freelance Service Agreement',versionNo:2,status:'pending',available:true,requestedAt:'2026-11-20T08:00:00Z'}
 ])}));
 await page.goto('/dashboard/expert/review-requests?view=past');
 await expect(page.getByRole('heading',{name:'Ananya Client',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Bruno Client',exact:true})).toHaveCount(0);await expect(page.getByRole('heading',{name:'Charu Client',exact:true})).toHaveCount(0);
 const ananya=page.getByRole('listitem').filter({has:page.getByRole('heading',{name:'Ananya Client',exact:true})});
 await expect(ananya).toContainText('Client');await expect(ananya).toContainText('Version 1');await expect(ananya).toContainText('Requested');await expect(ananya).toContainText('Due');
 await expect(ananya.getByRole('link',{name:'Open review',exact:true})).toHaveAttribute('href','/reviews/client-a-review');
 await expect(page.getByText('Client details appear after you accept the assignment.',{exact:true})).toBeVisible();
 await page.getByRole('textbox',{name:'Search reviews',exact:true}).fill('Ananya');await expect(page.getByRole('heading',{name:'Ananya Client',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Bruno Client',exact:true})).toHaveCount(0);
 await expect(page.getByRole('navigation',{name:'Review filters',exact:true})).toHaveCount(0);
 await page.getByRole('textbox',{name:'Search reviews',exact:true}).fill('');await page.screenshot({path:'/tmp/saraldocs-expert-client-review-cards.png',fullPage:true});
 await page.getByRole('link',{name:'Active Reviews',exact:true}).click();await expect(page.getByRole('heading',{name:'Active Reviews',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Charu Client',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Ananya Client',exact:true})).toHaveCount(0);await expect(page.getByRole('heading',{name:'Bruno Client',exact:true})).toHaveCount(0);
 await page.getByRole('link',{name:'Completed Reviews',exact:true}).click();await expect(page.getByRole('heading',{name:'Bruno Client',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Ananya Client',exact:true})).toHaveCount(0);await expect(page.getByRole('heading',{name:'Charu Client',exact:true})).toHaveCount(0);
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});


test('document expert continuity and confirmed handover keep private chat and saved reviews separate',async({page,browser})=>{
 test.setTimeout(90000);page.setDefaultTimeout(10000);await login(page);const id=await preparedDraft(page);await api(page,'POST',`/drafts/${id}/generate`,{});
 const directory=await api(page,'GET','/experts'),first=directory.find(e=>e.name==='Synthetic Expert'),replacement=directory.find(e=>e.name==='Synthetic Replacement Expert');
 const firstContext=await browser.newContext(),secondContext=await browser.newContext(),expert=await firstContext.newPage(),next=await secondContext.newPage();
 try{
  await page.goto(`/drafts/${id}/request-review?version=1`);await page.getByLabel('Reviewer',{exact:true}).selectOption(first.reviewerId);await page.getByLabel('What should the reviewer examine?').fill('Please check the project scope.');await page.getByRole('button',{name:'Submit review request',exact:true}).click();await confirmSharing(page);await expect(page).toHaveURL(/reviews\//);const reviewId=page.url().split('/').at(-1);
  await login(expert,'student@synthetic.invalid','Synthetic-password-123');await expert.goto(`/reviews/${reviewId}`);await expert.getByRole('button',{name:'Accept assignment',exact:true}).click();await expect(expert.getByRole('button',{name:'Accept assignment',exact:true})).toHaveCount(0);
  const original=(await api(page,'GET',`/drafts/${id}/collaboration`)).current;
  await page.goto(`/consultations?chat=${original.chatId}`);await page.getByLabel('Message review context',{exact:true}).selectOption(reviewId);await page.getByLabel('Your reply',{exact:true}).fill('Private discussion with the first expert.');await page.getByRole('button',{name:'Send reply',exact:true}).click();await expect(page.getByRole('log',{name:'Conversation messages',exact:true})).toContainText('Private discussion with the first expert.');await expect(page.getByRole('link',{name:'Regarding version 1',exact:true})).toBeVisible();
  await api(expert,'PUT',`/review-requests/${reviewId}`,{status:'completed',summary:'Please clarify the agreed deliverables.',outcome:'CHANGES_REQUESTED'});await api(page,'POST',`/drafts/${id}/generate`,{});
  await page.goto(`/drafts/${id}/request-review?version=2`);await expect(page.getByText('Synthetic Expert · Your document expert',{exact:true})).toBeVisible();await expect(page.getByRole('combobox',{name:'Reviewer',exact:true})).toHaveCount(0);await page.getByLabel('What should the reviewer examine?').fill('Review my updated deliverables.');await page.getByRole('button',{name:'Submit review request',exact:true}).click();await confirmSharing(page);await expect(page).toHaveURL(/reviews\//);const interruptedId=page.url().split('/').at(-1);
  await page.getByRole('button',{name:'Change expert',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Change this document’s expert?',exact:true});await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'Cancel',exact:true}).click();expect((await api(page,'GET',`/drafts/${id}/collaboration`)).current.status).toBe('ACTIVE');
  await page.getByRole('button',{name:'Change expert',exact:true}).click();await dialog.getByRole('button',{name:'Confirm and end connection',exact:true}).click();await expect(page.getByLabel('Replacement expert',{exact:true})).toBeVisible();expect((await api(page,'GET',`/review-requests/${interruptedId}`)).status).toBe('interrupted');
  await page.getByLabel('Replacement expert',{exact:true}).selectOption(String(replacement.id));await page.getByRole('checkbox',{name:'Share completed review summaries and formal clause comments with the replacement.',exact:true}).check();await page.getByLabel('Handover summary (optional, shared with the replacement)',{exact:true}).fill('Continue reviewing the deliverables.');await page.getByRole('button',{name:'Invite replacement',exact:true}).click();await confirmSharing(page);await expect(page.getByLabel('Replacement expert',{exact:true})).toHaveCount(0);
  const updated=(await api(page,'GET',`/drafts/${id}/collaboration`)).current;expect(updated.expertId).toBe(replacement.id);expect(updated.chatId).not.toBe(original.chatId);
  await login(next,'replacement@synthetic.invalid','Synthetic-password-123');await next.goto(`/consultations?chat=${updated.chatId}`);await expect(next.getByRole('button',{name:'Accept connection',exact:true})).toBeVisible();await next.getByRole('button',{name:'Accept connection',exact:true}).click();await expect(next.getByLabel('Your reply',{exact:true})).toBeVisible();await next.getByRole('button',{name:'Manage connection',exact:true}).click();await next.getByText('Client-approved handover',{exact:true}).click();await expect(next.getByText('Please clarify the agreed deliverables.',{exact:true})).toBeVisible();await expect(next.getByRole('log',{name:'Conversation messages',exact:true})).not.toContainText('Private discussion with the first expert.');
  expect((await expert.request.get(`/api/review-requests/${reviewId}`)).status()).toBe(404);expect((await api(expert,'GET','/consultations')).some(c=>c.draftId===id)).toBe(false);
  await page.goto(`/consultations?chat=${original.chatId}`);await expect(page.getByRole('log',{name:'Conversation messages',exact:true})).toContainText('Private discussion with the first expert.');await expect(page.getByLabel('Your reply',{exact:true})).toHaveCount(0);
  await page.goto(`/drafts/${id}/request-review?version=2`);await expect(page.getByText('Synthetic Replacement Expert · Your document expert',{exact:true})).toBeVisible();await page.screenshot({path:'/tmp/saraldocs-document-expert-handover.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});expect(await page.locator('body').evaluate(e=>e.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'/tmp/saraldocs-document-expert-handover-mobile.png',fullPage:true});
 }finally{await firstContext.close();await secondContext.close();}
});


test('My Documents opens agreements directly in the stepped workflow and preserves old bookmarks',async({page})=>{
 await login(page);const draft=await preparedDraft(page),saved=await preparedDraft(page);await api(page,'POST',`/drafts/${saved}/generate`,{});const snapshot=await api(page,'GET',`/drafts/${saved}/documents/1`);
 await page.goto('/dashboard/client/documents');await expect(page).toHaveURL(/\/documents$/);await expect(page.getByRole('heading',{name:'My documents',exact:true})).toBeVisible();await expect(page.locator(`a[href="/drafts/${draft}/fill"]`)).toBeVisible();await expect(page.locator(`a[href="/drafts/${saved}/documents"]`)).toBeVisible();
 await page.locator(`a[href="/drafts/${draft}/fill"]`).click();await expect(page).toHaveURL(new RegExp(`/drafts/${draft}/fill$`));let workflow=page.getByRole('navigation',{name:'Agreement workflow',exact:true});await expect(workflow.getByRole('link')).toHaveCount(4);await expect(workflow.getByRole('link',{name:'Details',exact:true})).toHaveAttribute('aria-current','step');await expect(page.locator('[name="client_name"]')).toHaveValue('Synthetic Client');await expect(page.getByRole('heading',{name:'Agreement status',exact:true})).toHaveCount(0);
 for(const [label,path] of [['Review','review'],['Preview','preview'],['Export','documents']]){await workflow.getByRole('link',{name:label,exact:true}).click();await expect(page).toHaveURL(new RegExp(`/drafts/${draft}/${path}$`));await expect(workflow.getByRole('link',{name:label,exact:true})).toHaveAttribute('aria-current','step');}
 await page.goto('/documents');await page.locator(`a[href="/drafts/${saved}/documents"]`).click();await expect(page.getByRole('heading',{name:'Generated versions',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Agreement status',exact:true})).toHaveCount(0);
 await page.goto(`/documents/${saved}`);await expect(page).toHaveURL(new RegExp(`/drafts/${saved}/documents$`));await page.goto(`/documents/${draft}`);await expect(page).toHaveURL(new RegExp(`/drafts/${draft}/fill$`));
 const expert=(await api(page,'GET','/experts')).find(e=>e.name==='Synthetic Expert');await api(page,'POST','/review-requests',{draftId:saved,versionNo:1,reviewerId:expert.reviewerId,description:'Review this saved agreement.'});await page.goto('/documents');await page.getByLabel('Filter by status',{exact:true}).selectOption('in_review');await expect(page.locator(`a[href="/drafts/${saved}/documents"]`)).toBeVisible();await expect(page.locator(`a[href="/drafts/${draft}/fill"]`)).toHaveCount(0);await page.locator(`a[href="/drafts/${saved}/documents"]`).click();await expect(page).toHaveURL(new RegExp(`/drafts/${saved}/documents$`));expect((await api(page,'GET',`/drafts/${saved}/documents/1`)).contentHash).toBe(snapshot.contentHash);
 await page.goto('/drafts');await expect(page).toHaveURL(/\/documents$/);await expect(page.locator(`a[href="/drafts/${draft}/fill"]`)).toBeVisible();await page.screenshot({path:'/tmp/saraldocs-my-documents-workflow.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.locator(`a[href="/drafts/${draft}/fill"]`).click();await expect(workflow.getByRole('link',{name:'Details',exact:true})).toBeVisible();await expect(workflow.getByRole('link',{name:'Export',exact:true})).toBeVisible();expect(await page.locator('body').evaluate(e=>e.scrollWidth<=innerWidth)).toBe(true);
});

test('admin document registry and review queues provide connected operational oversight',async({page,browser})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const ownerContext=await browser.newContext(),owner=await ownerContext.newPage(),expertContext=await browser.newContext(),expert=await expertContext.newPage();
 try{
  await owner.goto('/login');await api(owner,'POST','/auth/signup',{fullName:'Synthetic Operations Client',email:`ops-${Date.now()}@synthetic.invalid`,password:'Synthetic-password-123'});
  const id=await preparedDraft(owner);await api(owner,'POST',`/drafts/${id}/generate`,{});
  await login(expert,'student@synthetic.invalid','Synthetic-password-123');const identity=await api(expert,'GET','/dashboard'),reviewer=identity.students[0];
  const review=await api(owner,'POST','/review-requests',{draftId:id,versionNo:1,reviewerId:reviewer.id,description:'Private operational test request',requestedCompletionAt:'2020-01-01T00:00:00.000Z'});
  await login(page,'admin@saraldocs.in');await api(page,'PUT','/settings',{theme:'light'});await page.goto(`/dashboard/admin/documents?q=${id}`);
  const row=page.getByRole('row').filter({hasText:'Synthetic Operations Client'});await expect(row).toBeVisible();await expect(row).toContainText('Latest v1');await expect(row).toContainText('Past requested due date');await expect(row).toContainText('Accept or decline');
  await row.getByRole('button',{name:/Freelance Service Agreement/}).click();let dialog=page.getByRole('dialog',{name:'Document record',exact:true});await expect(dialog.getByRole('heading',{name:'Saved versions',exact:true})).toBeVisible();await expect(dialog.getByText('Version 1',{exact:true})).toBeVisible();await expect(dialog.getByText('Private operational test request',{exact:true})).toHaveCount(0);
  await page.screenshot({path:'/tmp/saraldocs-admin-document-record.png',fullPage:true});
  await dialog.getByRole('link',{name:'View active review',exact:true}).click();dialog=page.getByRole('dialog',{name:'Review record',exact:true});await expect(dialog.getByRole('heading',{name:'Review timing',exact:true})).toBeVisible();await expect(dialog).toContainText('Synthetic Operations Client');
  await dialog.getByRole('link',{name:'View document record',exact:true}).click();dialog=page.getByRole('dialog',{name:'Document record',exact:true});await expect(dialog.getByRole('heading',{name:'Saved versions',exact:true})).toBeVisible();
  await dialog.getByRole('link',{name:'View review rounds',exact:true}).click();await expect(page).toHaveURL(new RegExp(`reviews\\?document=${id}`));await expect(page.getByRole('row').filter({hasText:'Synthetic Operations Client'})).toBeVisible();
  await page.getByLabel('Review queue',{exact:true}).selectOption('waiting');await expect(page.getByRole('row').filter({hasText:'Synthetic Operations Client'})).toBeVisible();
  await api(expert,'PUT',`/review-requests/${review.id}`,{status:'accepted'});await page.getByRole('button',{name:'Refresh',exact:true}).click();await expect(page.getByText('No records match this view and search.',{exact:true})).toBeVisible();
  await page.getByLabel('Review queue',{exact:true}).selectOption('active');await expect(page.getByRole('row').filter({hasText:'Synthetic Operations Client'})).toContainText('Finish the review');
  await api(expert,'PUT',`/review-requests/${review.id}`,{status:'completed',summary:'Private operational test feedback',outcome:'CHANGES_REQUESTED'});await page.getByRole('button',{name:'Refresh',exact:true}).click();await expect(page.getByText('No records match this view and search.',{exact:true})).toBeVisible();
  await page.getByLabel('Review queue',{exact:true}).selectOption('completed');const completed=page.getByRole('row').filter({hasText:'Synthetic Operations Client'});await expect(completed).toBeVisible();await expect(completed).toContainText('Changes requested');await expect(completed).not.toContainText('Past requested due date');
  await page.screenshot({path:'/tmp/saraldocs-admin-review-queue.png',fullPage:true});
  await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();await expect(page.locator('html')).toHaveClass(/dark/);await page.waitForTimeout(400);await page.screenshot({path:'/tmp/saraldocs-admin-review-queue-dark.png',fullPage:true});
  await completed.getByRole('button',{name:/Freelance Service Agreement/}).click();dialog=page.getByRole('dialog',{name:'Review record',exact:true});await expect(dialog.getByText('This review round is closed.',{exact:true})).toBeVisible();
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/saraldocs-admin-operations-mobile.png',fullPage:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await dialog.getByRole('button',{name:'Close record',exact:true}).click();
  await page.setViewportSize({width:1440,height:900});await page.goto(`/dashboard/admin/documents?q=${id}`);await page.getByRole('row').filter({hasText:'Synthetic Operations Client'}).getByRole('button',{name:/Freelance Service Agreement/}).click();dialog=page.getByRole('dialog',{name:'Document record',exact:true});await expect(dialog.getByText('Update the agreement and submit a new saved version.',{exact:true})).toBeVisible();await dialog.getByRole('link',{name:'Manage account',exact:true}).first().click();await expect(page).toHaveURL(/dashboard\/admin\/users\?q=/);await expect(page.getByRole('row').filter({hasText:'Synthetic Operations Client'})).toBeVisible();expect(errors).toEqual([]);
 }finally{await ownerContext.close();await expertContext.close();}
});
