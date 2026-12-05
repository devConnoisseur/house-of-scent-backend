#define AppVersion "0.4.0"
[Setup]
AppId={{B1B58F13-9B62-4F2E-AD8A-4F2B5A1F8C32}
AppName=House of Scent
AppVersion={#AppVersion}
AppPublisher=House of Scent
DefaultDirName={commonappdata}\HouseOfScent
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
OutputDir=output
OutputBaseFilename=HouseOfScent-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=House of Scent
Uninstallable=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Dirs]
Name: "{app}\backups"; Permissions: users-modify

[Files]
Source: "docker-compose.yml"; DestDir: "{app}"; Flags: ignoreversion
Source: "install.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "start-shop.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "stop-shop.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "backup-shop.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "payload\hos-offline-images.tar.gz"; DestDir: "{app}\payload"; Flags: ignoreversion

[Icons]
Name: "{commondesktop}\House of Scent"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\start-shop.ps1"""; WorkingDir: "{app}"
Name: "{commonprograms}\House of Scent\Start House of Scent"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\start-shop.ps1"""; WorkingDir: "{app}"
Name: "{commonprograms}\House of Scent\Stop House of Scent"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\stop-shop.ps1"""; WorkingDir: "{app}"
Name: "{commonprograms}\House of Scent\Create a database backup"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\backup-shop.ps1"""; WorkingDir: "{app}"

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -STA -File ""{app}\install.ps1"""; Flags: waituntilterminated

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\stop-shop.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "StopHouseOfScent"
