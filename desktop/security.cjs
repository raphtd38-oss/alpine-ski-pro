const modes = ["windowed", "borderless", "fullscreen"];
const sizes = ["1280x720", "1600x900", "1920x1080", "2560x1440", "3840x2160"];
function display(value) {
  if (!modes.includes(value?.mode) || !sizes.includes(value.size)) return null;
  return { mode: value.mode, size: value.size };
}
function resource(url) {
  try {
    const u = new URL(url);
    if (
      u.protocol !== "ski:" ||
      u.host !== "game" ||
      u.port ||
      u.username ||
      u.password
    )
      return null;
    const file = decodeURIComponent(u.pathname.slice(1)) || "index.html";
    if (
      !/^[\w.-]+(?:\/[\w.-]+)*$/.test(file) ||
      file
        .split("/")
        .some(
          (part) =>
            part.startsWith(".") ||
            part.endsWith(".") ||
            /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part),
        )
    )
      return null;
    return file;
  } catch {
    return null;
  }
}
module.exports = { display, resource, sizes };
