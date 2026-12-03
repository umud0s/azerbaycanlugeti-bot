#!/usr/bin/env python3
"""Parolu stdin-dən oxuyub src/auth.ts ilə eyni formatda (scrypt:salt:hash) heşləyir."""
import hashlib, os, sys, unicodedata

pw = sys.stdin.read().rstrip("\r\n")
if len(pw) < 10:
    sys.exit("Parol ən azı 10 simvol olmalıdır.")
salt = os.urandom(16)
key = hashlib.scrypt(unicodedata.normalize("NFKC", pw).encode(), salt=salt, n=16384, r=8, p=1, dklen=64, maxmem=64 * 1024 * 1024)
print(f"scrypt:{salt.hex()}:{key.hex()}")
