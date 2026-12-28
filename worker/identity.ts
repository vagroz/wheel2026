import { createRemoteJWKSet, jwtVerify } from "jose";

const keys = createRemoteJWKSet(
	new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
export async function identity(token: string, client: string, nonce: string) {
	const { payload } = await jwtVerify(token, keys, {
		issuer: ["accounts.google.com", "https://accounts.google.com"],
		audience: client,
		algorithms: ["RS256"],
		requiredClaims: ["sub", "exp", "iat", "nonce"],
		maxTokenAge: "10m",
	});
	if (
		payload.nonce !== nonce ||
		!payload.sub ||
		(payload.azp && payload.azp !== client)
	)
		throw Error();
	return payload.sub;
}
