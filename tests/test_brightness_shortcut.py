import asyncio
import os
import struct
import unittest
from unittest.mock import patch

from py_modules.brightness_shortcut import ShortcutMonitor, is_brightness_shortcut


def report(*, steam=False, qam=False, x=0, y=0):
    data = bytearray(64)
    data[2] = 0x09
    if steam:
        data[9] = 1 << 5
    if qam:
        data[14] = 1 << 2
    struct.pack_into("<hh", data, 48, x, y)
    return bytes(data)


class ShortcutTests(unittest.TestCase):
    def test_both_modifiers_and_directions(self):
        for modifier in ("steam", "qam"):
            for y in (-32767, 32767):
                with self.subTest(modifier=modifier, y=y):
                    self.assertTrue(is_brightness_shortcut(report(**{modifier: True}, y=y)))

    def test_unrelated_inputs_do_not_activate(self):
        for data in (
            report(),
            report(y=32767),
            report(steam=True),
            report(qam=True, x=32767),
            report(steam=True, y=11999),
            report(qam=True, x=30000, y=20000),
            report(steam=True, x=0, y=32767)[:51],
            bytes(64),
        ):
            self.assertFalse(is_brightness_shortcut(data))

    def test_deadzone_boundary(self):
        self.assertTrue(is_brightness_shortcut(report(steam=True, y=12000)))
        self.assertTrue(is_brightness_shortcut(report(qam=True, y=-12000)))


class VisibilityTests(unittest.IsolatedAsyncioTestCase):
    async def test_visibility_follows_shortcut_and_expires_after_release(self):
        monitor = ShortcutMonitor()
        self.assertFalse(await monitor.wait_for_visibility(None))
        reader, writer = os.pipe()
        os.set_blocking(reader, False)
        with patch("py_modules.brightness_shortcut.DISPLAY_DURATION", 0.15):
            task = asyncio.create_task(monitor._read_controller(reader))
            try:
                os.write(writer, report(y=32767))
                await asyncio.sleep(0.04)
                self.assertFalse(monitor.visible)

                # Even a quick press/release between reads displays the bar.
                os.write(writer, report(steam=True, y=32767) + report())
                self.assertTrue(await asyncio.wait_for(monitor.wait_for_visibility(False), 0.5))
                self.assertTrue(monitor.visible)
                self.assertFalse(await asyncio.wait_for(monitor.wait_for_visibility(True), 0.5))
            finally:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
                os.close(reader)
                os.close(writer)

    async def test_controller_is_released_when_frontend_stops_requesting(self):
        monitor = ShortcutMonitor()
        reader, writer = os.pipe()
        os.set_blocking(reader, False)
        with (patch("py_modules.brightness_shortcut.FRONTEND_TIMEOUT", 0.1),
              patch("py_modules.brightness_shortcut.open_controller", return_value=reader) as open_device):
            task = asyncio.create_task(monitor.run())
            try:
                await asyncio.sleep(0.03)
                open_device.assert_not_called()
                await monitor.wait_for_visibility(None)
                await asyncio.sleep(0.03)
                open_device.assert_called_once()
                await asyncio.sleep(0.15)
                with self.assertRaises(OSError):
                    os.fstat(reader)
            finally:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
                os.close(writer)
                try:
                    os.close(reader)
                except OSError:
                    pass
