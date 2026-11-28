import type { ClientConfig } from "pg";

/**
 * Connection options for `new PrismaPg(...)` (the `pg` driver adapter).
 *
 * Why this exists: Supabase's pooler presents a chain that ends in Supabase's
 * own root CA, which is not in Node's default trust store, so a plain TLS
 * connection fails with "self-signed certificate in certificate chain"
 * (Prisma P1011). Instead of skipping verification, we trust Supabase's public
 * root CA explicitly and keep full certificate and
 * hostname verification enabled.
 *
 * `pg` (via pg-connection-string) replaces a supplied `ssl` object whenever the
 * connection string carries sslmode/sslcert/sslkey/sslrootcert, so those
 * parameters are stripped from the URL and the SSL decision is made here. The
 * Prisma CLI does not use `pg`, so migrations are unaffected.
 *
 * Hostname verification stays on: `pg` sets `servername` to the database host
 * for DNS names and supplies no `checkServerIdentity`, so Node verifies the
 * peer certificate against that hostname by default.
 *
 * Never log the URL or include it in an error message.
 */
const TLS_QUERY_PARAMS = ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

// Supabase public root CA, valid until 26 April 2031. If Supabase changes it,
// download the replacement from the Supabase dashboard (Database settings > SSL configuration).
const SUPABASE_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----
`;

export function pgAdapterOptions(connectionUrl: string): ClientConfig {
  let url: URL;
  try {
    url = new URL(connectionUrl);
  } catch {
    // Deliberately omit the URL itself from the message.
    throw new Error("The database connection URL is not a valid URL.");
  }

  for (const param of TLS_QUERY_PARAMS) {
    url.searchParams.delete(param);
  }

  const connectionString = url.toString();

  if (LOCAL_HOSTS.has(url.hostname)) {
    return { connectionString };
  }

  return {
    connectionString,
    ssl: { ca: SUPABASE_CA, rejectUnauthorized: true },
  };
}