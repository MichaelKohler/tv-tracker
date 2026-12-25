import {
  TVMazeAPIError,
  fetchJSONWithRateLimitRetry,
  fetchSearchResults,
  fetchShowIfExists,
  fetchShowIndexPage,
  fetchShowWithEmbededEpisodes,
} from "./maze.server";

const mockFetch = vi.fn<() => Promise<Partial<Response>>>();
global.fetch = mockFetch as unknown as typeof fetch;

describe("maze.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.clearAllTimers();
  });

  describe("TVMazeAPIError", () => {
    it("should create error with message and status code", () => {
      const error = new TVMazeAPIError("Test error", 404);

      expect(error.message).toBe("Test error");
      expect(error.statusCode).toBe(404);
      expect(error.name).toBe("TVMazeAPIError");
    });

    it("should create error with cause", () => {
      const cause = new Error("Original error");
      const error = new TVMazeAPIError("Test error", 500, cause);

      expect(error.message).toBe("Test error");
      expect(error.statusCode).toBe(500);
      expect(error.cause).toBe(cause);
    });
  });

  describe("fetchShowIndexPage", () => {
    it("returns the shows of the page", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [{ id: 1 }],
      });

      await expect(fetchShowIndexPage(7)).resolves.toEqual([{ id: 1 }]);
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.tvmaze.com/shows?page=7",
        expect.anything()
      );
    });

    it("returns null after the last page", async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 404, statusText: "" });

      await expect(fetchShowIndexPage(999)).resolves.toBeNull();
    });

    it("throws on other errors", async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 500, statusText: "" });

      await expect(fetchShowIndexPage(1)).rejects.toThrow(TVMazeAPIError);
    });
  });

  describe("fetchShowWithEmbededEpisodes", () => {
    it("should successfully fetch show with episodes", async () => {
      const mockResponse = {
        id: 123,
        name: "Test Show",
        _embedded: {
          episodes: [{ id: 1, name: "Episode 1" }],
        },
      };

      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockResponse,
      });

      const result = await fetchShowWithEmbededEpisodes("123");

      expect(result).toEqual(mockResponse);
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.tvmaze.com/shows/123?&embed=episodes",
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    it("should throw error on HTTP 404", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
        json: async () => ({}),
      });

      await expect(fetchShowWithEmbededEpisodes("999")).rejects.toThrow(
        TVMazeAPIError
      );
      await expect(fetchShowWithEmbededEpisodes("999")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Failed to fetch show with ID 999: Not Found")
      );

      const error = await fetchShowWithEmbededEpisodes("999").catch((e) => e);
      expect(error).toBeInstanceOf(TVMazeAPIError);
      expect((error as TVMazeAPIError).statusCode).toBe(404);
    });

    it("should throw error on HTTP 500", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        json: async () => ({}),
      });

      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toThrow(
        TVMazeAPIError
      );
      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toHaveProperty(
        "message",
        expect.stringContaining(
          "Failed to fetch show with ID 123: Internal Server Error"
        )
      );
    });

    it("should throw error on network failure", async () => {
      mockFetch.mockRejectedValue(new Error("Network error"));

      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toThrow(
        TVMazeAPIError
      );
      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Network error while fetching URL")
      );
    });

    it("should throw error on JSON parse failure", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw new Error("Invalid JSON");
        },
      });

      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toThrow(
        TVMazeAPIError
      );
      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Failed to parse JSON response from URL")
      );
    });

    it("should throw error on timeout", async () => {
      const abortError = new Error("The operation was aborted");
      abortError.name = "AbortError";

      mockFetch.mockRejectedValue(abortError);

      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toThrow(
        TVMazeAPIError
      );
      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Request timeout after 10000ms")
      );
    });

    it("should throw error on invalid response format (null)", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => null,
      });

      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toThrow(
        TVMazeAPIError
      );
      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Invalid response format for show with ID 123")
      );
    });

    it("should throw error on invalid response format (string)", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => "invalid",
      });

      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toThrow(
        TVMazeAPIError
      );
      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Invalid response format for show with ID 123")
      );
    });

    it("should throw error on invalid response format (number)", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => 123,
      });

      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toThrow(
        TVMazeAPIError
      );
      await expect(fetchShowWithEmbededEpisodes("123")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Invalid response format for show with ID 123")
      );
    });
  });

  describe("fetchSearchResults", () => {
    it("should successfully fetch search results", async () => {
      const mockResponse = [
        { show: { id: 1, name: "Show 1" } },
        { show: { id: 2, name: "Show 2" } },
      ];

      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockResponse,
      });

      const result = await fetchSearchResults("test");

      expect(result).toEqual(mockResponse);
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.tvmaze.com/search/shows?q=test",
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    it("should URL-encode special characters in the search query", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [],
      });

      await fetchSearchResults("batman & robin");

      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.tvmaze.com/search/shows?q=batman%20%26%20robin",
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    it("should successfully fetch empty search results", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [],
      });

      const result = await fetchSearchResults("nonexistent");

      expect(result).toEqual([]);
    });

    it("should throw error on HTTP 404", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
        json: async () => ({}),
      });

      await expect(fetchSearchResults("test")).rejects.toThrow(TVMazeAPIError);
      await expect(fetchSearchResults("test")).rejects.toHaveProperty(
        "message",
        expect.stringContaining(
          'Failed to search for shows with query "test": Not Found'
        )
      );

      const error = await fetchSearchResults("test").catch((e) => e);
      expect(error).toBeInstanceOf(TVMazeAPIError);
      expect((error as TVMazeAPIError).statusCode).toBe(404);
    });

    it("should throw error on HTTP 500", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        json: async () => ({}),
      });

      await expect(fetchSearchResults("test")).rejects.toThrow(TVMazeAPIError);
      await expect(fetchSearchResults("test")).rejects.toHaveProperty(
        "message",
        expect.stringContaining(
          'Failed to search for shows with query "test": Internal Server Error'
        )
      );
    });

    it("should throw error on network failure", async () => {
      mockFetch.mockRejectedValue(new Error("Network error"));

      await expect(fetchSearchResults("test")).rejects.toThrow(TVMazeAPIError);
      await expect(fetchSearchResults("test")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Network error while fetching URL")
      );
    });

    it("should throw error on JSON parse failure", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw new Error("Invalid JSON");
        },
      });

      await expect(fetchSearchResults("test")).rejects.toThrow(TVMazeAPIError);
      await expect(fetchSearchResults("test")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Failed to parse JSON response from URL")
      );
    });

    it("should throw error on timeout", async () => {
      const abortError = new Error("The operation was aborted");
      abortError.name = "AbortError";

      mockFetch.mockRejectedValue(abortError);

      await expect(fetchSearchResults("test")).rejects.toThrow(TVMazeAPIError);
      await expect(fetchSearchResults("test")).rejects.toHaveProperty(
        "message",
        expect.stringContaining("Request timeout after 10000ms")
      );
    });

    it("should throw error on invalid response format (object)", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ invalid: "object" }),
      });

      await expect(fetchSearchResults("test")).rejects.toThrow(TVMazeAPIError);
      await expect(fetchSearchResults("test")).rejects.toHaveProperty(
        "message",
        expect.stringContaining(
          'Invalid response format for search query "test": expected array'
        )
      );
    });

    it("should throw error on invalid response format (null)", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => null,
      });

      await expect(fetchSearchResults("test")).rejects.toThrow(TVMazeAPIError);
      await expect(fetchSearchResults("test")).rejects.toHaveProperty(
        "message",
        expect.stringContaining(
          'Invalid response format for search query "test": expected array'
        )
      );
    });

    it("should throw error on invalid response format (string)", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => "invalid",
      });

      await expect(fetchSearchResults("test")).rejects.toThrow(TVMazeAPIError);
      await expect(fetchSearchResults("test")).rejects.toHaveProperty(
        "message",
        expect.stringContaining(
          'Invalid response format for search query "test": expected array'
        )
      );
    });
  });

  describe("fetchShowIfExists", () => {
    it("returns the show", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 123, ended: "2024-01-01" }),
      });

      await expect(fetchShowIfExists("123")).resolves.toEqual({
        id: 123,
        ended: "2024-01-01",
      });
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.tvmaze.com/shows/123",
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    it("returns null on a 404", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
      });

      await expect(fetchShowIfExists("999")).resolves.toBeNull();
    });

    it("retries after a rate limit", async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: false, status: 429 })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: 123 }),
        });

      await expect(
        fetchShowIfExists("123", { retryDelayMs: 0 })
      ).resolves.toEqual({ id: 123 });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("throws on other HTTP errors", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      });

      await expect(fetchShowIfExists("123")).rejects.toThrow(
        "500 Internal Server Error"
      );
    });
  });

  describe("fetchJSONWithRateLimitRetry", () => {
    const url = "https://api.tvmaze.com/episodes/1";
    const rateLimited = { ok: false, status: 429, statusText: "Too Many" };

    it("returns the parsed JSON body", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 1 }),
      });

      await expect(fetchJSONWithRateLimitRetry(url)).resolves.toEqual({
        id: 1,
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("retries after a rate limit and returns the later response", async () => {
      mockFetch.mockResolvedValueOnce(rateLimited).mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 1 }),
      });

      await expect(
        fetchJSONWithRateLimitRetry(url, { retryDelayMs: 0 })
      ).resolves.toEqual({ id: 1 });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("gives up once the retries are used up", async () => {
      mockFetch.mockResolvedValue(rateLimited);

      const error: TVMazeAPIError = await fetchJSONWithRateLimitRetry<never>(
        url,
        {
          maxRetries: 2,
          retryDelayMs: 0,
        }
      ).catch((e) => e);

      expect(error).toBeInstanceOf(TVMazeAPIError);
      expect(error.statusCode).toBe(429);
      expect(error.message).toContain("Still rate limited after 2 retries");
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it("waits the retry delay between attempts", async () => {
      vi.useFakeTimers();
      try {
        mockFetch.mockResolvedValueOnce(rateLimited).mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: 1 }),
        });

        const result = fetchJSONWithRateLimitRetry(url, { retryDelayMs: 5000 });
        await vi.advanceTimersByTimeAsync(4999);
        expect(mockFetch).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(1);
        await expect(result).resolves.toEqual({ id: 1 });
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it("throws without retrying on a 404", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
      });

      const error: TVMazeAPIError = await fetchJSONWithRateLimitRetry<never>(
        url
      ).catch((e) => e);

      expect(error).toBeInstanceOf(TVMazeAPIError);
      expect(error.statusCode).toBe(404);
      expect(error.message).toContain("404 Not Found");
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("throws on a network failure", async () => {
      mockFetch.mockRejectedValue(new Error("socket hang up"));

      await expect(fetchJSONWithRateLimitRetry(url)).rejects.toThrow(
        "Network error while fetching URL"
      );
    });
  });
});
