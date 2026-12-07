const outcomes = {
  open: "The track stays open and remains an active part of the community.",
  fading: "The track stays open, but the excitement around it begins to fade.",
  closed: "The track shuts down.",
  memories: "The track shuts down, but its memories remain."
};

const result = new URLSearchParams(window.location.search).get("result");
const message = outcomes[result];
const messageElement = document.querySelector(".outcome__message");

if (!message || !messageElement) {
  window.location.replace(new URL("./unlocked.html", import.meta.url).href);
} else {
  messageElement.textContent = message;
}
