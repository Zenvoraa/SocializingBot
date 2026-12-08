# GitHub Release Checklist

Before public publication:

1. Confirm that no real bot tokens, passwords, private keys, certificates, database dumps, or `.env` files are tracked.
2. Review third-party code and choose a license only after confirming ownership.
3. Run backend tests and admin production build.
4. Run `bash -n` on all scripts and ShellCheck when available.
5. Test the installer in an isolated Ubuntu environment.
6. Prepare a tagged stable release rather than publishing an unstable branch.
7. Publish a GitHub Release and attach source ZIP only after maintainer approval.
8. Use the release installer URL, not the development branch URL.

Suggested release flow:

```powershell
cd C:\Users\rahma\OneDrive\Desktop\datingbot
git status
git add -A
git diff --cached --stat
git commit -m "Prepare public release"
git tag -a v1.0.0 -m "DatingBot v1.0.0"
git push origin main
git push origin v1.0.0
```

Raw installer URL after publication:

```text
https://raw.githubusercontent.com/Zenvoraa/SocializingBot/main/scripts/install.sh
```

One-line server command:

```bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/SocializingBot/main/scripts/install.sh | sudo bash
```

Do not run GitHub commands that publish the repository or push commits unless explicitly authorized.
