// Vercel function: a visitor's note for Yaldidi. The webhook of the notes channel comes from the
// project settings (YALDIDI_NOTES_WEBHOOK_URL). YALDIDI_NOTES=off closes it.
import { noteResponse } from '../src/yaldidi/note.js';

export function POST(request: Request): Promise<Response> {
  return noteResponse(request, process.env, (url, init) => fetch(url, init));
}
