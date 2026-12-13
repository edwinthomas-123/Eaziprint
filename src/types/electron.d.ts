export interface WindowsPrinterInfo {
  name: string;
  displayName: string;
  description: string;
  isDefault: boolean;
  status?: number;
}

export interface DesktopAuthResult {
  idToken?: string;
  accessToken?: string | null;
  user?: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL?: string | null;
  };
  cancelled?: boolean;
  error?: string;
}

export interface ElectronAPI {
  isElectron: boolean;
  platform: string;

  // Desktop OAuth Authentication
  startGoogleLogin: () => Promise<DesktopAuthResult>;
  cancelGoogleLogin: () => Promise<{ success: boolean }>;

  // Windows Printer Hardware Management
  getWindowsPrinters: () => Promise<{ success: boolean; printers: WindowsPrinterInfo[]; error?: string }>;
  printDirect: (options: {
    printerName: string;
    fileUrl?: string;
    filePath?: string;
    silent?: boolean;
    copies?: number;
    color?: boolean;
    duplex?: boolean;
    paperSize?: string;
  }) => Promise<{ success: boolean; printerName?: string; error?: string }>;
  printTestPage: (printerName: string) => Promise<{ success: boolean; message?: string; error?: string }>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
