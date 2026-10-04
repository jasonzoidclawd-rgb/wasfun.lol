import socket
s = socket.socket(); s.bind(("127.0.0.1", 0)); s.listen(1)
c = socket.socket(); c.connect(s.getsockname()); a, _ = s.accept(); c.sendall(b"ok")
assert a.recv(2) == b"ok"; print("loopback: bind, connect and accept work")
try:
    e = socket.socket(); e.settimeout(5); e.connect(("192.0.2.1", 9))
    raise SystemExit("outside connect was NOT denied")
except PermissionError as x:
    print("outside connect 192.0.2.1:9 denied:", x)
try:
    socket.getaddrinfo("example.com", 443)
    raise SystemExit("name lookup was NOT denied")
except socket.gaierror as x:
    print("name lookup example.com denied:", x)
