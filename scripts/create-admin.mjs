// Creates a Supabase Auth admin user and an active admin_profiles row.
// Run locally with the service role key in .env.local. Never run in the browser.
// Usage: npm run create-admin -- you@company.com "Full Name" super_admin
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'node:fs';

if (existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

const [email, fullName, role = 'coordinator'] = process.argv.slice(2);
if (!email || !fullName || !['super_admin', 'coordinator'].includes(role)) {
  console.error('Usage: npm run create-admin -- <email> "<full name>" <super_admin|coordinator>');
  process.exit(1);
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const password = process.env.ADMIN_INITIAL_PASSWORD;
if (!password || password.length < 12) {
  console.error('Set ADMIN_INITIAL_PASSWORD (12+ characters) in .env.local for the first login, then change it.');
  process.exit(1);
}

const { data: created, error: createError } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
});
if (createError) {
  console.error('Could not create auth user:', createError.message);
  process.exit(1);
}

const { error: profileError } = await supabase.from('admin_profiles').insert({
  id: created.user.id,
  full_name: fullName,
  role,
  is_active: true,
});
if (profileError) {
  console.error('Auth user created but profile insert failed:', profileError.message);
  process.exit(1);
}
console.log(`Admin created: ${email} (${role}). Sign in and change the password now.`);
