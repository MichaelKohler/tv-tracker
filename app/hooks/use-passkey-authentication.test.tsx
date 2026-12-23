import { act, renderHook } from "@testing-library/react";

import { usePasskeyAuthentication } from "./use-passkey-authentication";

type AuthenticatedCallback = Parameters<
  ReturnType<typeof usePasskeyAuthentication>["authenticate"]
>[0];

const stubCredentialRequest = (get: () => Promise<unknown>) => {
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: { get },
  });
};

const bytes = () => new Uint8Array([1, 2, 3]).buffer;

const authenticatorCredential = {
  id: "credential-id",
  rawId: bytes(),
  type: "public-key",
  response: {
    authenticatorData: bytes(),
    clientDataJSON: bytes(),
    signature: bytes(),
  },
  getClientExtensionResults: () => ({}),
};

describe("usePasskeyAuthentication", () => {
  beforeEach(() => {
    vi.stubGlobal("PublicKeyCredential", vi.fn<() => void>());
    vi.stubGlobal(
      "fetch",
      vi
        .fn<() => Promise<Response>>()
        .mockImplementation(() =>
          Promise.resolve(
            Response.json({ challenge: "dGVzdA", rpId: "localhost" })
          )
        )
    );
    stubCredentialRequest(() => Promise.resolve(authenticatorCredential));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "credentials");
  });

  it("passes the credential to the callback", async () => {
    const onAuthenticated = vi.fn<AuthenticatedCallback>();
    const { result } = renderHook(() => usePasskeyAuthentication());

    await act(() => result.current.authenticate(onAuthenticated));

    expect(fetch).toHaveBeenCalledWith("/passkey/reauth-options");
    expect(onAuthenticated).toHaveBeenCalledWith(
      expect.objectContaining({ id: "credential-id", rawId: "AQID" })
    );
    expect(result.current.passkeyError).toBeNull();
  });

  it("fetches the options from the given URL", async () => {
    const { result } = renderHook(() =>
      usePasskeyAuthentication({ optionsUrl: "/passkey/login-options" })
    );

    await act(() =>
      result.current.authenticate(vi.fn<AuthenticatedCallback>())
    );

    expect(fetch).toHaveBeenCalledWith("/passkey/login-options");
  });

  it("stays pending until the callback has finished", async () => {
    let finishCallback = () => {};
    const callbackResult = new Promise<void>((resolve) => {
      finishCallback = resolve;
    });
    const { result } = renderHook(() => usePasskeyAuthentication());

    let authentication = Promise.resolve();
    await act(async () => {
      authentication = result.current.authenticate(() => callbackResult);
    });
    expect(result.current.isAuthenticating).toBe(true);

    await act(async () => {
      finishCallback();
      await authentication;
    });
    expect(result.current.isAuthenticating).toBe(false);
  });

  it.each([
    ["NotAllowedError", "Authentication canceled or timed out"],
    ["NotSupportedError", "Your browser doesn't support passkeys"],
    ["AbortError", "Authentication was canceled"],
  ])("maps %s to a readable message", async (errorName, message) => {
    stubCredentialRequest(() =>
      Promise.reject(
        Object.assign(new Error("raw browser message"), { name: errorName })
      )
    );
    const onAuthenticated = vi.fn<AuthenticatedCallback>();
    const { result } = renderHook(() => usePasskeyAuthentication());

    await act(() => result.current.authenticate(onAuthenticated));

    expect(result.current.passkeyError).toBe(message);
    expect(result.current.isAuthenticating).toBe(false);
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it("explains when the browser does not support passkeys", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    const { result } = renderHook(() => usePasskeyAuthentication());

    await act(() =>
      result.current.authenticate(vi.fn<AuthenticatedCallback>())
    );

    expect(result.current.passkeyError).toBe(
      "Your browser doesn't support passkeys"
    );
  });

  it("hides technical details when the options can not be fetched", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
    const { result } = renderHook(() => usePasskeyAuthentication());

    await act(() =>
      result.current.authenticate(vi.fn<AuthenticatedCallback>())
    );

    expect(result.current.passkeyError).toBe(
      "Passkey verification failed. Please try again."
    );
  });

  it("reports an error thrown by the callback and clears it on the next attempt", async () => {
    const { result } = renderHook(() => usePasskeyAuthentication());

    await act(() =>
      result.current.authenticate(() =>
        Promise.reject(new Error("Verification failed"))
      )
    );
    expect(result.current.passkeyError).toBe("Verification failed");

    await act(() =>
      result.current.authenticate(vi.fn<AuthenticatedCallback>())
    );
    expect(result.current.passkeyError).toBeNull();
  });
});
