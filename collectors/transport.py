"""SafeSG HTTPS transport for macOS hosts with an exhausted ephemeral range."""
import errno
from http.client import HTTPSConnection
import random
import socket
import sys
from urllib.request import HTTPSHandler as StandardHTTPSHandler


def exhausted():
    # Test allocation without listening, sending data or inspecting other apps.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        try:
            probe.bind(("", 0))
        except OSError as error:
            return error.errno in (errno.EADDRNOTAVAIL, errno.EADDRINUSE)
    return False


def connect(address, timeout=socket._GLOBAL_DEFAULT_TIMEOUT, source_address=None):
    try:
        return socket.create_connection(address, timeout, source_address)
    except OSError as original:
        # An IPv6 route error can mask an earlier IPv4 allocation failure.
        if (sys.platform != "darwin" or source_address or address[1] != 443
                or original.errno not in (errno.EADDRNOTAVAIL, errno.EHOSTUNREACH, errno.ENETUNREACH)
                or not exhausted()):
            raise
        # No SO_REUSEADDR, listeners, kernel changes or forced socket closes.
        # An occupied source port is skipped. DNS, host and TLS checks stay intact.
        for port in random.sample(range(43700, 43956), 12):
            try:
                return socket.create_connection(address, timeout, ("", port))
            except OSError as error:
                if error.errno != errno.EADDRINUSE:
                    raise
        raise original


class ScannerConnection(HTTPSConnection):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._create_connection = connect


class HTTPSHandler(StandardHTTPSHandler):
    def https_open(self, req):
        return self.do_open(ScannerConnection, req, context=self._context)
