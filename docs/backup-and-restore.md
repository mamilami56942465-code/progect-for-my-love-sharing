# Encrypted Backup & Dry-Run Restore Guide

All fellowship backups are encrypted using **AES-256-GCM** with keys derived via **PBKDF2-SHA256 (210,000 iterations)** and protected by an integrity **SHA-256** plaintext checksum.

## 1. Exporting an Encrypted Backup (In-App — Recommended)

1. Sign in as a Department Leader and open **Access & Backup**.
2. Under **Encrypted Backup Export**, enter a strong passphrase (at least 12 characters) agreed upon by Love Sharing leadership.
3. Click **Export encrypted `.lsbackup.enc`**.
4. Encryption runs locally inside the browser before download; no plaintext backup file is saved to disk.
5. Store the `.lsbackup.enc` file in an approved offline / private leadership archive (**never commit `.lsbackup.enc` or passphrases to Git** — both `backups/` and `*.lsbackup.enc` are ignored in `.gitignore`).

## 2. Dry-Run Verification (In-App)

1. Open **Access & Backup → Dry-Run Restore Verification**.
2. Enter the backup passphrase and select the `.lsbackup.enc` file.
3. The app decrypts the archive in memory, verifies the AES-GCM authentication tag, confirms the SHA-256 checksum, and checks foreign-key integrity across all 13 collections (`members`, `memberPrivate`, `families`, `familyParentAssignments`, `semesters`, `activities`, `participationRecords`, `pointTransactions`, etc.) **without modifying any live Firestore documents**.

## 3. CLI Backup & Dry-Run Verification

You can also verify or create encrypted backups from the command line:

```bash
# Generate an encrypted synthetic verification backup
BACKUP_PASSPHRASE="YourStrongPassphrase2026!" \
  npx tsx scripts/backup-firestore.ts --synthetic --output ./backups/synthetic-check.lsbackup.enc

# Run a safe dry-run integrity check on any encrypted backup
BACKUP_PASSPHRASE="YourStrongPassphrase2026!" \
  npx tsx scripts/restore-firestore.ts --input ./backups/synthetic-check.lsbackup.enc --dry-run
```

## 4. Backup Stewardship Cadence

- Export a fresh encrypted backup **before closing each semester**, **before annual leadership handover**, and **at least once per month** during active campus terms.
- Keep the passphrase separate from the backup file (e.g., passed in person between outgoing and incoming Love Sharing coordinators).
