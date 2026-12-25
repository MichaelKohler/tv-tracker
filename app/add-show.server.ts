import { logError, logInfo } from "./logger.server";
import { addShow } from "./models/show.server";

export interface AddShowResult {
  error?: string;
  showId?: string;
  status: number;
}

export async function addShowFromRequest(
  request: Request,
  userId: string
): Promise<AddShowResult> {
  const formData = await request.formData();
  const showId = formData.get("showId");

  if (typeof showId !== "string" || !/^\d+$/.test(showId)) {
    return { error: "ADDING_SHOW_FAILED", status: 400 };
  }

  logInfo("Adding show to watchlist", { showId });

  try {
    await addShow(userId, showId);
  } catch (error) {
    logError("Failed to add show to user's watchlist", { showId }, error);

    return { error: "ADDING_SHOW_FAILED", showId, status: 500 };
  }

  logInfo("Show added to watchlist successfully", { showId });

  return { showId, status: 200 };
}
