import { afterEach, beforeEach, vi } from "vite-plus/test";

// Create hoisted mocks
const mockVariantFn = vi.hoisted(() => vi.fn<() => unknown>());
const mockBooleanFn = vi.hoisted(() => vi.fn<() => unknown>());

// Mock the Flipt module
vi.mock("@flipt-io/flipt", async () => ({
  ...(await vi.importActual("@flipt-io/flipt")),
  FliptClient: vi.fn<new () => object>(
    class {
      evaluation = {
        variant: mockVariantFn,
        boolean: mockBooleanFn,
      };
    }
  ),
  AuthenticationStrategy: vi.fn<new () => object>(
    class {
      authenticate = vi
        .fn<() => Map<string, string>>()
        .mockReturnValue(new Map([["Authorization", "Basic test-token"]]));
    }
  ),
}));

// Import after mocking the flipt client
// oxlint-disable-next-line import/first
import {
  FLAGS,
  DEFAULT_FLAG_VALUES,
  evaluateVariant,
  evaluateBoolean,
  evaluateBooleanFromScripts,
} from "./flags.server";

// Store original environment variables
const originalEnv = process.env;

describe("Flags", () => {
  beforeEach(() => {
    // Only clearing as otherwise we'd have to re-mock the entire module
    vi.clearAllMocks();
    // Reset environment variables
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("FLAGS constant", () => {
    it("FLAGS is an object", () => {
      expect(typeof FLAGS).equal("object");
    });

    it("has a default value for every flag", () => {
      expect(Object.keys(DEFAULT_FLAG_VALUES).sort()).toEqual(
        Object.values(FLAGS).sort()
      );
    });
  });

  describe("evaluateVariant", () => {
    it("returns null when FLIPT_ENVIRONMENT is empty", async () => {
      process.env.FLIPT_ENVIRONMENT = "";

      const result = await evaluateVariant("test-flag", "test-user-id");

      expect(result).toBeNull();
      expect(mockVariantFn).not.toHaveBeenCalled();
    });

    it("calls flipt client when FLIPT_ENVIRONMENT is set", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      const mockResponse = { match: true, variantKey: "test-variant" };
      mockVariantFn.mockResolvedValue(mockResponse);

      const result = await evaluateVariant("test-flag", "test-user-id");

      expect(result).equal("test-variant");
      expect(mockVariantFn).toHaveBeenCalledWith({
        namespaceKey: "default",
        flagKey: "test-flag",
        entityId: "test-user-id",
        context: {},
      });
    });

    it("returns null when no variant matches", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockVariantFn.mockResolvedValue({ match: false, variantKey: "" });

      const result = await evaluateVariant("test-flag", "test-user-id");

      expect(result).toBeNull();
    });

    it("handles different flag names", async () => {
      process.env.FLIPT_ENVIRONMENT = "test";
      mockVariantFn.mockResolvedValue({
        match: true,
        variantKey: "test-variant",
      });

      await evaluateVariant("another-flag", "test-user-id");

      expect(mockVariantFn).toHaveBeenCalledWith({
        namespaceKey: "default",
        flagKey: "another-flag",
        entityId: "test-user-id",
        context: {},
      });
    });

    it("asks flipt anonymously without a user ID", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockVariantFn.mockResolvedValue({
        match: true,
        variantKey: "test-variant",
      });

      await evaluateVariant("test-flag", undefined);

      expect(mockVariantFn).toHaveBeenCalledWith({
        namespaceKey: "default",
        flagKey: "test-flag",
        entityId: "",
        context: {},
      });
    });
  });

  describe("evaluateBoolean", () => {
    it("returns correct values for E2E environment when FLIPT_ENVIRONMENT is empty", async () => {
      process.env.FLIPT_ENVIRONMENT = "";

      // Maintenance mode should be disabled (app available)
      const maintenanceResult = await evaluateBoolean(
        "maintenance-mode-disabled",
        "test-user-id"
      );
      expect(maintenanceResult).equal(true);

      // Signup should be enabled
      const signupResult = await evaluateBoolean(
        "signup-disabled",
        "test-user-id"
      );
      expect(signupResult).equal(false);

      // Other flags should default to true
      const otherResult = await evaluateBoolean(FLAGS.PLEX, "test-user-id");
      expect(otherResult).equal(true);

      expect(mockBooleanFn).not.toHaveBeenCalled();
    });

    it("returns enabled value when flipt client returns response", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockResolvedValue({ enabled: true });

      const result = await evaluateBoolean(FLAGS.SEARCH, "test-user-id");

      expect(result).equal(true);
      expect(mockBooleanFn).toHaveBeenCalledWith({
        namespaceKey: "default",
        flagKey: FLAGS.SEARCH,
        entityId: "test-user-id",
        context: {},
      });
    });

    it("returns false when flag is disabled", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockResolvedValue({ enabled: false });

      const result = await evaluateBoolean(FLAGS.SEARCH, "test-user-id");

      expect(result).equal(false);
    });

    it("asks flipt anonymously without a user ID", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockResolvedValue({ enabled: true });

      await evaluateBoolean(FLAGS.SEARCH, undefined);

      expect(mockBooleanFn).toHaveBeenCalledWith({
        namespaceKey: "default",
        flagKey: FLAGS.SEARCH,
        entityId: "",
        context: {},
      });
    });

    it("returns default value when flipt client returns null", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockResolvedValue(null);

      const result = await evaluateBoolean(FLAGS.SEARCH, "test-user-id");

      expect(result).equal(DEFAULT_FLAG_VALUES[FLAGS.SEARCH]);
    });

    it("returns default value when flipt client returns undefined", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockResolvedValue(undefined);

      const result = await evaluateBoolean(FLAGS.ARCHIVE, "test-user-id");

      expect(result).equal(DEFAULT_FLAG_VALUES[FLAGS.ARCHIVE]);
    });

    it("returns default value when flipt client rejects with network error", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockRejectedValue(new Error("Network error"));

      const result = await evaluateBoolean(
        FLAGS.UPCOMING_ROUTE,
        "test-user-id"
      );

      expect(result).equal(DEFAULT_FLAG_VALUES[FLAGS.UPCOMING_ROUTE]);
    });

    it("handles different environment values", async () => {
      process.env.FLIPT_ENVIRONMENT = "test-env";
      mockBooleanFn.mockResolvedValue({ enabled: true });

      const result = await evaluateBoolean(FLAGS.SEARCH, "test-user-id");

      expect(result).equal(true);
      expect(mockBooleanFn).toHaveBeenCalledOnce();
    });

    it("returns true for SIGNUP_DISABLED flag on error (signup closed)", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockRejectedValue(new Error("Network error"));

      const result = await evaluateBoolean(
        FLAGS.SIGNUP_DISABLED,
        "test-user-id"
      );

      expect(result).equal(true);
    });

    it("returns true for SIGNUP_DISABLED flag when flipt returns null", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockResolvedValue(null);

      const result = await evaluateBoolean(
        FLAGS.SIGNUP_DISABLED,
        "test-user-id"
      );

      expect(result).equal(true);
    });

    it("returns false for SIGNUP_DISABLED flag when FLIPT_ENVIRONMENT is empty", async () => {
      process.env.FLIPT_ENVIRONMENT = "";

      const result = await evaluateBoolean(
        FLAGS.SIGNUP_DISABLED,
        "test-user-id"
      );

      expect(result).equal(false);
      expect(mockBooleanFn).not.toHaveBeenCalled();
    });

    it("returns true for MAINTENANCE_MODE_DISABLED flag on error (inverted logic)", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockRejectedValue(new Error("Network error"));

      const result = await evaluateBoolean(
        FLAGS.MAINTENANCE_MODE_DISABLED,
        "test-user-id"
      );

      expect(result).equal(true);
    });

    it("returns false for PLEX flag on error (optional feature)", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockRejectedValue(new Error("Network error"));

      const result = await evaluateBoolean(FLAGS.PLEX, "test-user-id");

      expect(result).equal(false);
    });

    it("returns false for PASSKEY_REGISTRATION flag on error", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockRejectedValue(new Error("Network error"));

      const result = await evaluateBoolean(
        FLAGS.PASSKEY_REGISTRATION,
        "test-user-id"
      );

      expect(result).equal(false);
    });

    it("logs a structured error when flipt fails", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockBooleanFn.mockRejectedValue(new Error("Network error"));
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      await evaluateBoolean(FLAGS.SEARCH, "test-user-id");

      expect(JSON.parse(String(consoleError.mock.calls[0]![0]))).toMatchObject({
        message: "Failed to evaluate boolean flag, using default",
        context: { flag: FLAGS.SEARCH },
        error: { message: "Network error" },
      });
    });
  });

  describe("evaluateVariant error handling", () => {
    it("returns null when flipt client throws error", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockVariantFn.mockRejectedValue(new Error("Service unavailable"));

      const result = await evaluateVariant("test-flag", "test-user-id");

      expect(result).toBeNull();
    });

    it("returns null when flipt client network fails", async () => {
      process.env.FLIPT_ENVIRONMENT = "production";
      mockVariantFn.mockRejectedValue(new Error("Connection timeout"));

      const result = await evaluateVariant("test-flag", "test-user-id");

      expect(result).toBeNull();
    });
  });

  describe("evaluateBooleanFromScripts", () => {
    beforeEach(() => {
      process.env.FLIPT_ENVIRONMENT = "production";
    });

    it("returns true without asking flipt when FLIPT_ENVIRONMENT is empty", async () => {
      process.env.FLIPT_ENVIRONMENT = "";

      const result = await evaluateBooleanFromScripts(FLAGS.FETCH_FROM_SOURCE);

      expect(result).equal(true);
      expect(mockBooleanFn).not.toHaveBeenCalled();
    });

    it("returns enabled value when flipt client returns response", async () => {
      mockBooleanFn.mockResolvedValue({ enabled: true });

      const result = await evaluateBooleanFromScripts(FLAGS.FETCH_FROM_SOURCE);

      expect(result).equal(true);
      expect(mockBooleanFn).toHaveBeenCalledWith({
        namespaceKey: "default",
        flagKey: FLAGS.FETCH_FROM_SOURCE,
        entityId: "scripts",
        context: {},
      });
    });

    it("returns false when the flag is disabled", async () => {
      mockBooleanFn.mockResolvedValue({ enabled: false });

      await expect(
        evaluateBooleanFromScripts(FLAGS.FETCH_FROM_SOURCE)
      ).resolves.toBe(false);
    });

    it("throws when flipt client throws error", async () => {
      const cause = new Error("Connection timeout");
      mockBooleanFn.mockRejectedValue(cause);

      const error = await evaluateBooleanFromScripts(
        FLAGS.FETCH_FROM_SOURCE
      ).catch((e) => e);

      expect(error).toBeInstanceOf(Error);
      expect(error.message).toBe(
        "Failed to evaluate boolean flag fetch-from-source from scripts"
      );
      expect(error.cause).toBe(cause);
    });

    it("throws when flipt client returns null", async () => {
      mockBooleanFn.mockResolvedValue(null);

      await expect(
        evaluateBooleanFromScripts(FLAGS.FETCH_FROM_SOURCE)
      ).rejects.toThrow("Flipt returned no result for flag fetch-from-source");
    });
  });
});
