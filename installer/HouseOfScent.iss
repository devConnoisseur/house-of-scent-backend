#ifndef AppVersion
  #define AppVersion "0.5.0"
#endif
#ifndef BuildDir
  #define BuildDir "build\windows"
#endif
#ifndef OutputDir
  #define OutputDir "artifacts"
#endif

[Setup]
AppId={{B6A6F1C8-9B1B-4A37-8F7E-5E2A7A6D4C11}
AppName=House of Scent
AppVersion={#AppVersion}
AppPublisher=House of Scent
AppPublisherURL=https://github.com/devConnoisseur/house-of-scent-backend
DefaultDirName={autopf}\House of Scent
DefaultGroupName=House of Scent
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
OutputDir={#OutputDir}
OutputBaseFilename=HouseOfScent-Setup-{#AppVersion}-x64
SetupLogging=yes
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
Uninstallable=yes
UninstallDisplayName=House of Scent
VersionInfoVersion={#AppVersion}.0
VersionInfoCompany=House of Scent
VersionInfoDescription=House of Scent local inventory installer

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "{#BuildDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\House of Scent\Open House of Scent"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\scripts\windows\open-house-of-scent.vbs"""
Name: "{autodesktop}\House of Scent"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\scripts\windows\open-house-of-scent.vbs"""; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Run]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\scripts\windows\open-house-of-scent.vbs"""; Description: "Open House of Scent"; Flags: postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\scripts\windows\uninstall-windows.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "HouseOfScentStopServices"

[Code]
var
  OwnerPage: TInputQueryWizardPage;

function IsOwnerInitialized: Boolean;
var
  Value: Cardinal;
begin
  Result := RegQueryDWordValue(HKLM, 'Software\HouseOfScent', 'OwnerInitialized', Value) and (Value = 1);
end;

procedure InitializeWizard;
begin
  OwnerPage := CreateInputQueryPage(
    wpSelectDir,
    'Set up your business',
    'Create the first owner account',
    'These details are stored on this computer. The owner can change the business identity and logo later in Business Settings.'
  );
  OwnerPage.Add('Business / shop name', False);
  OwnerPage.Add('Owner full name', False);
  OwnerPage.Add('Owner email address', False);
  OwnerPage.Add('Owner password (at least 12 characters)', True);
  OwnerPage.Add('Confirm owner password', True);
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (PageID = OwnerPage.ID) and IsOwnerInitialized;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  BusinessName, OwnerName, OwnerEmail, Password, ConfirmPassword: String;
begin
  Result := True;
  if CurPageID <> OwnerPage.ID then Exit;

  BusinessName := Trim(OwnerPage.Values[0]);
  OwnerName := Trim(OwnerPage.Values[1]);
  OwnerEmail := Trim(OwnerPage.Values[2]);
  Password := OwnerPage.Values[3];
  ConfirmPassword := OwnerPage.Values[4];

  if (BusinessName = '') or (Length(BusinessName) > 80) then begin
    MsgBox('Enter a business name (1 to 80 characters).', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  if OwnerName = '' then begin
    MsgBox('Enter the owner full name.', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  if (Pos('@', OwnerEmail) < 2) or (Pos('.', OwnerEmail) < 4) then begin
    MsgBox('Enter a valid owner email address.', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  if Length(Password) < 12 then begin
    MsgBox('The owner password must contain at least 12 characters.', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  if Password <> ConfirmPassword then begin
    MsgBox('The password confirmation does not match.', mbError, MB_OK);
    Result := False;
    Exit;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ServiceExe: String;
  ResultCode: Integer;
begin
  Result := '';
  ServiceExe := ExpandConstant('{app}\service\HouseOfScentService.exe');
  if RegKeyExists(HKLM, 'SYSTEM\CurrentControlSet\Services\HouseOfScentApp') and FileExists(ServiceExe) then begin
    Exec(ServiceExe, 'stop', ExpandConstant('{app}\service'), SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Exec(ServiceExe, 'uninstall', ExpandConstant('{app}\service'), SW_HIDE, ewWaitUntilTerminated, ResultCode);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  OwnerFile, OwnerValues, OwnerArgs, PowerShell, ScriptPath: String;
  ResultCode: Integer;
begin
  if CurStep <> ssPostInstall then Exit;

  OwnerFile := ExpandConstant('{tmp}\hos-owner-setup.txt');
  OwnerArgs := '';
  if not IsOwnerInitialized then begin
    if WizardSilent then begin
      OwnerValues :=
        ExpandConstant('{param:BusinessName|}') + #13#10 +
        ExpandConstant('{param:OwnerName|}') + #13#10 +
        ExpandConstant('{param:OwnerEmail|}') + #13#10 +
        ExpandConstant('{param:OwnerPassword|}');
      if (ExpandConstant('{param:BusinessName|}') = '') or
         (ExpandConstant('{param:OwnerName|}') = '') or
         (ExpandConstant('{param:OwnerEmail|}') = '') or
         (ExpandConstant('{param:OwnerPassword|}') = '') then
        RaiseException('Silent installation requires /BusinessName, /OwnerName, /OwnerEmail and /OwnerPassword parameters.');
    end else begin
      OwnerValues :=
        OwnerPage.Values[0] + #13#10 +
        OwnerPage.Values[1] + #13#10 +
        OwnerPage.Values[2] + #13#10 +
        OwnerPage.Values[3];
    end;
    SaveStringToFile(OwnerFile, UTF8Encode(OwnerValues), False);
    OwnerArgs := ' -OwnerFile "' + OwnerFile + '"';
  end;

  PowerShell := ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe');
  ScriptPath := ExpandConstant('{app}\scripts\windows\install-windows.ps1');
  if not Exec(PowerShell,
    '-NoProfile -ExecutionPolicy Bypass -File "' + ScriptPath + '"' + OwnerArgs,
    ExpandConstant('{app}'), SW_SHOW, ewWaitUntilTerminated, ResultCode) then
    RaiseException('Could not start the Windows installation setup script.');

  DeleteFile(OwnerFile);
  if ResultCode <> 0 then
    RaiseException('House of Scent setup failed. The database has been preserved. Review ProgramData\HouseOfScent\logs\installer.log and run the installer again after correcting the issue.');
end;
