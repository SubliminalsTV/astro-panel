export interface ServerStatus {
  online: boolean;
  build: string | null;
  serverUrl: string | null;
  ownerName: string | null;
  saveGameName: string | null;
  playersInGame: number | null;
  maxInGamePlayers: number | null;
  playersKnownToGame: number | null;
  uptimeSeconds: number | null;
  averageFps: number | null;
  hasPassword: boolean | null;
  enforcingWhitelist: boolean | null;
  creativeMode: boolean | null;
}

export interface Player {
  playerGuid: string;
  playerName: string;
  playerCategory: string;
  inGame: boolean;
  index: number;
}

export interface SaveInfo {
  file: string;
  name: string;
  sizeBytes: number;
  modified: number;
}
