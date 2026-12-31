/**
 * Disables a sign-in account and revokes its existing sessions.
 *
 *   gcloud auth application-default login
 *   GOOGLE_CLOUD_PROJECT=your-project node scripts/disable-user.mjs person@example.com
 */
async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || process.argv.length !== 3) {
    console.error("Usage: node scripts/disable-user.mjs person@example.com");
    process.exitCode = 1;
    return;
  }

  const [{ applicationDefault, initializeApp }, { getAuth }] = await Promise.all([import("firebase-admin/app"), import("firebase-admin/auth")]);
  initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT, ...(process.env.FIREBASE_AUTH_EMULATOR_HOST ? {} : { credential: applicationDefault() }) });
  const auth = getAuth();
  const user = await auth.getUserByEmail(email);
  await auth.updateUser(user.uid, { disabled: true });
  await auth.revokeRefreshTokens(user.uid);
  console.log(`${email} is disabled and its refresh tokens are revoked`);
}

main().catch((error) => {
  console.error(error?.code ?? error?.message ?? String(error));
  process.exitCode = 1;
});
