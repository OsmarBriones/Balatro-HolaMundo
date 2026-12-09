# Pending

Format: see `.paws/core/FORMATS.md` section 4.

### P-001 — Create the remote repository
Type: human
Status: open
Origin: F4.1
Priority: now
Added: 2026-12-09
Unblock: A public remote repository exists and is configured as origin.
Verify: `git remote get-url origin`
1. Tell the agent yes when it shows the repository name and who can see it; it creates the repository for you.
2. If it says it cannot, create an account at github.com and sign in to GitHub on this computer when the agent asks.
3. Tell the agent you are done. Never send a password or a token in the chat.
