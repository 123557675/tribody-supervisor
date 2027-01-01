"""Generate one device-local HTTPS leaf for the chosen private address. No CA or trust-store changes."""
from datetime import datetime,timezone,timedelta
from pathlib import Path
import sys,ipaddress
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID,ExtendedKeyUsageOID
ip=ipaddress.IPv4Address(sys.argv[1])
if not ip.is_private:raise ValueError('private interface required')
root=Path(__file__).resolve().parent/'data'/'mobile'
root.mkdir(parents=True,exist_ok=True)
key=ec.generate_private_key(ec.SECP256R1())
now=datetime.now(timezone.utc)
subject=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'TriBody LAN')])
cert=(x509.CertificateBuilder().subject_name(subject).issuer_name(subject)
    .public_key(key.public_key()).serial_number(x509.random_serial_number())
    .not_valid_before(now-timedelta(minutes=5)).not_valid_after(now+timedelta(days=180))
    .add_extension(x509.BasicConstraints(ca=False,path_length=None),critical=True)
    .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ip)]),critical=False)
    .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]),critical=False)
    .sign(key,hashes.SHA256()))
pem=serialization.Encoding.PEM
(root/'lan.key').write_bytes(key.private_bytes(pem,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
(root/'lan.crt').write_bytes(cert.public_bytes(pem))
