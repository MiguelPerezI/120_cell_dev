// Public configuration for the notebook + chat gist backends.
//
// We DON'T ship a gist ID — each user picks (or creates) one on first
// unlock, and the choice is persisted per device. Two separate keys
// keep the notebook's gist independent from the chat's gist.

export const PAT_STORAGE_KEY = '120cell_gh_pat';
export const CHAT_GIST_PAT_STORAGE_KEY = '120cell_chat_gh_pat';
export const CHAT_TRANSCRIPT_HEIGHT_KEY = '120cell_chat_transcript_h';

export const NOTEBOOK_GIST_ID_KEY = '120cell_notebook_gist_id';
export const CHAT_GIST_ID_KEY = '120cell_chat_gist_id';

export const DEFAULT_GIST_FILENAME = '120_cell_notebook.txt';
export const DEFAULT_GIST_DESCRIPTION = '120-cell notebook (auto-created)';
