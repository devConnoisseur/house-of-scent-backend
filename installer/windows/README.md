# House of Scent Windows installer

The Windows installer is built by .github/workflows/windows-installer.yml. The workflow builds the Linux/amd64 application image, pulls the matching PostgreSQL image, saves both as an offline Docker image archive, then compiles HouseOfScent-Setup.exe with Inno Setup.

## Shop-computer requirements

- Windows 10/11 64-bit.
- Docker Desktop installed with the WSL 2 backend and started before first-time setup.
- Virtualisation enabled in BIOS/UEFI and WSL 2 available.
- Recommended: 8 GB RAM, SSD, and a dedicated always-on shop PC.
- Other cashier computers need only a browser on the same private Wi-Fi/LAN.

Docker Desktop is a prerequisite and is not bundled or relicensed by this installer. Review Docker Desktop's commercial-use terms for the customer's organisation; some larger businesses require a paid Docker subscription. The installer opens the official Docker Desktop download page if it cannot find Docker. Once Docker Desktop and the offline images are present, the House of Scent app and PostgreSQL can be installed and run without internet.

## What Setup does

1. Copies a prebuilt application image and PostgreSQL image from the installer payload; no TypeScript source tree or build toolchain is shipped.
2. Collects the first owner name, email and password.
3. Generates local PostgreSQL and JWT secrets and writes a restricted .env under %ProgramData%\HouseOfScent.
4. Enables local signed-license enforcement by default.
5. Loads the offline images, starts PostgreSQL and the app, waits for database readiness, and creates the initial owner.
6. Adds a Windows Firewall allow rule for the selected app port on the Private profile only.
7. Starts the browser on the local shop URL.

The app image contains compiled JavaScript, Prisma runtime files and browser assets; it does not contain the original TypeScript source tree. This is source-code minimisation, not tamper-proof DRM: a determined local administrator can still inspect runtime files or alter their machine.

## Daily use

- Desktop shortcut: Start House of Scent.
- Start menu: Stop House of Scent.
- Start menu: Create a database backup.
- Automatic compressed PostgreSQL backups are written to %ProgramData%\HouseOfScent\backups daily and retained for 30 days.
- Other computers on the same private network open http://SHOP-PC-IP:SHOP_PORT (use the port selected during setup; default 3000). Set the Windows network profile to Private. Do not expose the app to the public internet or forward the port on the router.
- Keep Docker Desktop configured to start with Windows. Containers use restart: unless-stopped.

## Manual offline licensing

The app starts with licensing enforcement enabled. The activation screen shows an installation ID. The shop sends that ID to the vendor after payment; the vendor issues a signed HOS1. key on the vendor workstation and sends it back. The customer pastes it into the activation screen. No cloud account or online payment check is used.

The vendor's private signing key must never be included in the installer. Only the public verification key compiled into the app image is shipped. See the root README for the local license register and renewal commands.

## Data safety

Uninstalling the Windows application stops the containers but does not delete the named PostgreSQL volume or the %ProgramData%\HouseOfScent backup directory. Keep additional encrypted/off-site backups. Test restore procedures before relying on a backup.
