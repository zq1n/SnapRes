# Valorant only

Check **Valorant only** beside True Stretch Resolutions, then select an available stretch preset. SnapRes stays open and applies it after the Valorant game window gains focus. Alt-Tab away to restore the display mode recorded before switching. Returning to Valorant applies the preset again.

Uncheck the box to apply the selected preset globally, as in normal SnapRes mode. Selecting a revert or custom resolution clears the automatic selection. The checkbox starts off each time SnapRes opens.

Focus detection also sees Valorant's menus. The original setup guide recommends switching only after entering a match. This option cannot distinguish a match from a menu.

The existing display switching and Setup operations are unchanged. Windows may briefly blank the screen during a mode change. Setup can change system-wide display settings. Normal app shutdown attempts to restore the previous mode while automatic switching is active. A crash or failed Windows display change can prevent restoration.

The focus check uses Windows foreground-window information and the game process name. It does not read game memory or modify game files. Riot's enforcement decisions cannot be guaranteed.
