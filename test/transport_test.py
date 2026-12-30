import errno
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'collectors'))
import transport


class TransportTests(unittest.TestCase):
    address = ('example.invalid', 443)

    @patch('transport.sys.platform', 'darwin')
    def test_no_retry_for_publisher_or_route_errors_when_ports_available(self):
        for error, empty in [(errno.ECONNREFUSED, True), (errno.EHOSTUNREACH, False),
                             (errno.ETIMEDOUT, True), (errno.EADDRNOTAVAIL, False)]:
            with patch('transport.socket.create_connection', side_effect=OSError(error, 'test')) as request, patch('transport.exhausted',return_value=empty):
                with self.assertRaises(OSError):
                    transport.connect(self.address)
                self.assertEqual(request.call_count, 1)

    @patch('transport.sys.platform', 'darwin')
    @patch('transport.exhausted',return_value=True)
    def test_busy_ports_are_skipped_only_in_scanner(self, _):
        with patch('transport.socket.create_connection', side_effect=[
            OSError(errno.EADDRNOTAVAIL,'test'), OSError(errno.EADDRINUSE,'test'), 'ok']) as request:
            self.assertEqual(transport.connect(self.address,4), 'ok')
            self.assertEqual(request.call_count,3)
            self.assertNotEqual(request.call_args_list[1],request.call_args_list[2])
            self.assertEqual(request.call_args.args[:2], (self.address,4))
            self.assertIn(request.call_args.args[2][1], range(43700,43956))

    def test_handler_keeps_certificate_verification(self):
        import ssl
        ctx=ssl.create_default_context()
        conn=transport.ScannerConnection(self.address[0],context=ctx)
        self.assertIs(conn._context,ctx)
        self.assertIs(conn._create_connection,transport.connect)
        self.assertTrue(ctx.check_hostname)
