import {
  formatRuntime,
  getPasswordValidationError,
  padNumber,
  parsePasskeyCredential,
  safeRedirect,
  sanitizeInput,
  validateAndSanitizeEmail,
  validateEmail,
  validatePassword,
} from "./utils";

describe("Utility Functions", () => {
  describe("safeRedirect", () => {
    it.each([
      "/",
      "/tv",
      "/tv/123?page=2#episodes",
      "/tv?redirect=//evil.com",
      "/tv#//evil.com",
      "/%5Cevil.com",
    ])("allows the same-origin path %j", (to) => {
      expect(safeRedirect(to, "/fallback")).toBe(to);
    });

    it.each([
      "https://evil.com",
      "javascript:alert(1)",
      "evil.com",
      "//evil.com",
      "///evil.com",
      "/\\evil.com",
      "/\\/evil.com",
      "\\\\evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r\n/evil.com",
      "/.//evil.com",
      "/..//evil.com",
      "/tv/..//evil.com",
      "/./\\evil.com",
      "/\\[",
      "/tv\r\nSet-Cookie: a=b",
    ])("rejects the unsafe target %j", (to) => {
      expect(safeRedirect(to, "/fallback")).toBe("/fallback");
    });

    it("falls back for missing or non-string values", () => {
      expect(safeRedirect(null, "/fallback")).toBe("/fallback");
      expect(safeRedirect(undefined, "/fallback")).toBe("/fallback");
      expect(safeRedirect("", "/fallback")).toBe("/fallback");
      expect(safeRedirect(new File([], "name"), "/fallback")).toBe("/fallback");
    });

    it("uses / as the default fallback", () => {
      expect(safeRedirect("//evil.com")).toBe("/");
    });
  });

  describe("validateEmail", () => {
    it("returns false for non-emails", () => {
      expect(validateEmail(undefined)).equal(false);
      expect(validateEmail(null)).equal(false);
      expect(validateEmail("")).equal(false);
      expect(validateEmail("not-an-email")).equal(false);
      expect(validateEmail("n@")).equal(false);
    });

    it("returns true for emails", () => {
      expect(validateEmail("kody@example.com")).equal(true);
    });
  });

  describe("validatePassword", () => {
    it("returns false for invalid passwords", () => {
      expect(validatePassword(undefined)).equal(false);
      expect(validatePassword(null)).equal(false);
      expect(validatePassword("")).equal(false);
      expect(validatePassword("short")).equal(false);
      expect(validatePassword("1234567")).equal(false); // 7 characters
    });

    it("returns true for valid passwords", () => {
      expect(validatePassword("12345678")).equal(true); // 8 characters
      expect(validatePassword("simplepassword")).equal(true);
      expect(validatePassword("password123")).equal(true);
      expect(validatePassword("UPPERCASE")).equal(true);
      expect(validatePassword("special!@#$")).equal(true);
    });
  });

  describe("getPasswordValidationError", () => {
    it("returns correct error messages", () => {
      expect(getPasswordValidationError(undefined)).equal(
        "Password is required"
      );
      expect(getPasswordValidationError(null)).equal("Password is required");
      expect(getPasswordValidationError("")).equal("Password is required");
      expect(getPasswordValidationError("short")).equal(
        "Password must be at least 8 characters long"
      );
      expect(getPasswordValidationError("1234567")).equal(
        "Password must be at least 8 characters long"
      );
    });

    it("returns null for valid passwords", () => {
      expect(getPasswordValidationError("12345678")).equal(null);
      expect(getPasswordValidationError("simplepassword")).equal(null);
      expect(getPasswordValidationError("password123")).equal(null);
    });
  });

  describe("sanitizeInput", () => {
    it("removes control characters and trims", () => {
      expect(sanitizeInput("normal text")).equal("normal text");
      expect(sanitizeInput("  spaced  ")).equal("spaced");
      expect(sanitizeInput("text\x00with\x1Fcontrol")).equal("textwithcontrol");
      expect(sanitizeInput("text\x7Fwith\x01more")).equal("textwithmore");
    });

    it("handles non-string input", () => {
      expect(sanitizeInput(undefined)).equal("");
      expect(sanitizeInput(null)).equal("");
      expect(sanitizeInput(123)).equal("");
      expect(sanitizeInput({})).equal("");
    });
  });

  describe("validateAndSanitizeEmail", () => {
    it("returns sanitized email for valid input", () => {
      expect(validateAndSanitizeEmail("TEST@EXAMPLE.COM")).equal(
        "test@example.com"
      );
      expect(validateAndSanitizeEmail("  user@domain.com  ")).equal(
        "user@domain.com"
      );
      expect(validateAndSanitizeEmail("User.Name@Example.Org")).equal(
        "user.name@example.org"
      );
    });

    it("returns null for invalid input", () => {
      expect(validateAndSanitizeEmail("invalid")).equal(null);
      expect(validateAndSanitizeEmail("")).equal(null);
      expect(validateAndSanitizeEmail(null)).equal(null);
      expect(validateAndSanitizeEmail(undefined)).equal(null);
      expect(validateAndSanitizeEmail("not-an-email")).equal(null);
    });
  });

  describe("padNumber", () => {
    it("returns same number if no padding needed", () => {
      expect(padNumber(10)).equal("10");
      expect(padNumber(100)).equal("100");
      expect(padNumber(1000)).equal("1000");
    });

    it("returns padded number", () => {
      expect(padNumber(1)).equal("01");
      expect(padNumber(9)).equal("09");
    });
  });

  describe("parsePasskeyCredential", () => {
    it("returns missing for null", () => {
      expect(parsePasskeyCredential(null)).toEqual({ status: "missing" });
    });

    it("returns missing for an empty string", () => {
      expect(parsePasskeyCredential("")).toEqual({ status: "missing" });
    });

    it("returns missing for a file", () => {
      expect(
        parsePasskeyCredential(new File(["{}"], "credential.json"))
      ).toEqual({ status: "missing" });
    });

    it("returns invalid for malformed JSON", () => {
      expect(parsePasskeyCredential("{not json")).toEqual({
        status: "invalid",
      });
    });

    it("returns the parsed credential for valid JSON", () => {
      expect(parsePasskeyCredential(JSON.stringify({ id: "cred" }))).toEqual({
        status: "valid",
        credential: { id: "cred" },
      });
    });
  });

  describe("formatRuntime", () => {
    it.each([
      [0, ""],
      [1, "1 minute"],
      [45, "45 minutes"],
      [60, "1 hour"],
      [61, "1 hour and 1 minute"],
      [125, "2 hours and 5 minutes"],
    ])("formats %i minutes as %j", (minutes, expected) => {
      expect(formatRuntime(minutes)).toBe(expected);
    });
  });
});
