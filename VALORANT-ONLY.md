# Valorant only

Valorant Only starts unchecked each time SnapRes opens.

1. Select a normal resolution under **Revert Back** if you want to set the desktop mode explicitly.
2. Select a **True Stretch Resolution**, then check **Valorant only**. You can also check it before selecting the stretch.
3. Keep SnapRes open or minimized on the taskbar. When you tab into Valorant, SnapRes briefly focuses its own window, reapplies the selected stretch, waits for the display mode to settle, then returns focus to Valorant and minimizes.
4. Holding Alt-Tab or opening Windows Start or Search keeps the current resolution. Selecting another application restores the desktop mode.

Closing SnapRes quits it. Keep it open or minimized for automatic switching. Opening SnapRes over another application does not activate the stretch. Windows can deny a focus request. If SnapRes cannot obtain focus, it skips the change instead of applying it while Valorant is focused.

The wait checks for a continuous matching display mode and restarts when Windows reports a display change. Windows does not expose a reliable signal that the monitor has finished showing a black screen, so a short delay is still necessary.

Selecting **Revert Back** immediately applies that resolution and disables Valorant Only. Unchecking Valorant Only applies the selected stretch globally.

If no Revert Back mode was selected, SnapRes uses the display mode observed before the manual stretch. If it starts with a recognized stretch already active, it attempts to use the monitor's native mode.

The focus check uses Windows window information and the game process name. The monitor-filling check uses window bounds, so it cannot distinguish borderless fullscreen from another window that exactly fills the monitor. The original TRUE stretch and Setup methods are unchanged. Display changes may briefly blank the screen. Normal shutdown attempts to restore the desktop mode while automatic switching is active. A crash or failed Windows display change can prevent restoration.

The Windows installer is unsigned. The executable, installer and shortcuts use the SnapRes logo.
