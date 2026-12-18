import asyncio
import os
import struct
import time
from pathlib import Path


# Steam Deck HID input report (Linux hid-steam driver).
STEAM_DECK_HID_ID = "0003:000028DE:00001205"
INPUT_INTERFACE = "02"
REPORT_SIZE = 64
JOYSTICK_DEADZONE = 12000
DISPLAY_DURATION = 1.0
WAIT_TIMEOUT = 5.0
FRONTEND_TIMEOUT = 10.0


def is_brightness_shortcut(report: bytes) -> bool:
    if len(report) != REPORT_SIZE or report[2] != 0x09:
        return False

    steam_pressed = bool(report[9] & (1 << 5))
    qam_pressed = bool(report[14] & (1 << 2))
    x, y = struct.unpack_from("<hh", report, 48)
    return (
        (steam_pressed or qam_pressed)
        and abs(y) >= JOYSTICK_DEADZONE
        and abs(y) > abs(x)
    )


def open_controller() -> int | None:
    for entry in Path("/sys/class/hidraw").glob("hidraw*"):
        try:
            device = (entry / "device").resolve(strict=True)
            properties = (device / "uevent").read_text().splitlines()
            if f"HID_ID={STEAM_DECK_HID_ID}" not in properties:
                continue

            # Only the controller interface carries the Deck input reports.
            interface = next(
                (parent / "bInterfaceNumber" for parent in device.parents
                 if (parent / "bInterfaceNumber").is_file()),
                None,
            )
            if interface is None or interface.read_text().strip() != INPUT_INTERFACE:
                continue

            return os.open(f"/dev/{entry.name}", os.O_RDONLY | os.O_NONBLOCK)
        except OSError:
            continue

    return None


class ShortcutMonitor:
    def __init__(self):
        self.visible = False
        self._changed = asyncio.Event()
        self._frontend_requested = asyncio.Event()
        self._last_request = -float("inf")

    def _frontend_active(self) -> bool:
        return time.monotonic() - self._last_request < FRONTEND_TIMEOUT

    def _set_visible(self, visible: bool):
        if self.visible != visible:
            self.visible = visible
            self._changed.set()
            self._changed = asyncio.Event()

    async def wait_for_visibility(self, previous: bool | None) -> bool:
        self._last_request = time.monotonic()
        self._frontend_requested.set()
        if self.visible == previous:
            try:
                await asyncio.wait_for(self._changed.wait(), timeout=WAIT_TIMEOUT)
            except asyncio.TimeoutError:
                pass
        return self.visible

    async def _read_controller(self, fd: int):
        last_shortcut = -float("inf")
        while self._frontend_active():
            # Read all pending reports, including combinations pressed and released
            # between two iterations. The descriptor is read-only and never grabbed.
            for _ in range(64):
                try:
                    report = os.read(fd, REPORT_SIZE)
                except BlockingIOError:
                    break
                if not report:
                    raise OSError("Controller disconnected")
                if is_brightness_shortcut(report):
                    last_shortcut = time.monotonic()

            self._set_visible(time.monotonic() - last_shortcut < DISPLAY_DURATION)
            await asyncio.sleep(0.02)

    async def run(self):
        while True:
            # Do not hold the HID interface while Steam has no active frontend.
            if not self._frontend_active():
                self._frontend_requested.clear()
                await self._frontend_requested.wait()

            fd = open_controller()
            if fd is not None:
                try:
                    await self._read_controller(fd)
                except OSError:
                    pass
                finally:
                    os.close(fd)
                    self._set_visible(False)

            # Retry when the built-in controller is missing or reconnects.
            await asyncio.sleep(2)
