module.exports = function requireExternalBrowserAuthorization() {
  if (process.env.MC_EXTERNAL_BROWSER_AUTHORIZED !== "1")
    throw new Error(
      "Retained automated external runners are disabled by default. Use the in-app browser for UI/gameplay checks and reuse Chrome with native input for captured mouse checks, following AGENTS.md.",
    );
};
