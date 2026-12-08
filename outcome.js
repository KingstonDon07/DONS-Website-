const outcomes = {
  open: {
    message: "The track stays open and remains an active part of the community.",
    stages: [
      "images/Race-track-stays open/stage-1-p1.png",
      "images/Race-track-stays open/stage-2-p1.png",
      "images/Race-track-stays open/stage-3-p1.png"
    ]
  },
  fading: {
    message: "The track stays open, but the excitement around it begins to fade.",
    stages: [
      "images/Race-track-abandoned/stage-1-p2.png",
      "images/Race-track-abandoned/stage-2-p2.png",
      "images/Race-track-abandoned/stage-3.p2.png"
    ]
  },
  closed: {
    message: "The track shuts down.",
    imageScale: 0.75,
    stages: [
      "images/Track-shuts down/stage-1-n1.png",
      "images/Track-shuts down/stage-2-n1.png",
      "images/Track-shuts down/stage-3-n1.png",
      "images/Track-shuts down/stage-4-n1.png"
    ]
  },
  memories: {
    message: "The track shuts down, but its memories remain.",
    stages: [
      "images/Track-shuts-down - memory/stage-1-n2.png",
      "images/Track-shuts-down - memory/stage-2-n2.png",
      "images/Track-shuts-down - memory/stage-3-n2.png"
    ]
  }
};

const clockFrames = Array.from({ length: 5 }, (_, index) =>
  new URL(`./images/Clock-Animation/clock-${index + 1}.png`, import.meta.url).href
);
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const result = new URLSearchParams(window.location.search).get("result");
const outcome = outcomes[result];
const images = Array.from(document.querySelectorAll(".outcome__image"));
const timeline = document.querySelector(".outcome__timeline");
const timelineTrack = document.querySelector(".outcome__timeline-track");
const timelineFill = document.querySelector(".outcome__timeline-fill");
const story = document.querySelector(".outcome__story");
const message = document.querySelector(".outcome__message");
const backLink = document.querySelector(".outcome__back");
const errorMessage = document.querySelector(".outcome__error");

if (!outcome) {
  window.location.replace(new URL("./unlocked.html", import.meta.url).href);
} else if (
  images.length !== 2 ||
  !timeline ||
  !timelineTrack ||
  !timelineFill ||
  !story ||
  !message ||
  !backLink ||
  !errorMessage
) {
  throw new Error("The outcome page is missing required animation elements.");
} else {
  message.textContent = outcome.message;
  for (const stageImage of images) {
    stageImage.style.setProperty("--stage-scale", String(outcome.imageScale || 1));
  }
  images[0].src = clockFrames[0];
  images[0].classList.add("is-visible");
  runOutcome(outcome.stages).catch((error) => {
    console.error("Unable to play the Hurst Park outcome animation.", error);
    errorMessage.textContent = "The future of Hurst Park could not be loaded.";
    errorMessage.hidden = false;
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, reducedMotion ? 0 : milliseconds));
}

function preloadImage(url) {
  return new Promise((resolve, reject) => {
    const preloadedImage = new Image();
    preloadedImage.onload = () => resolve(preloadedImage);
    preloadedImage.onerror = () => reject(new Error(`Unable to load image: ${url}`));
    preloadedImage.src = url;
  });
}

function updateTimeline(progress) {
  const percentage = Math.round(progress * 100);
  timelineFill.style.width = `${percentage}%`;
  timelineTrack.setAttribute("aria-valuenow", String(percentage));
  timelineTrack.setAttribute("aria-valuetext", `Year ${Math.round(1962 + progress * (2026 - 1962))}`);
}

function animateTimeline(progress, duration) {
  if (reducedMotion) {
    updateTimeline(progress);
    return Promise.resolve();
  }

  const startProgress = Number(timelineTrack.getAttribute("aria-valuenow")) / 100;
  const startTime = performance.now();

  return new Promise((resolve) => {
    function frame(currentTime) {
      const amount = Math.min((currentTime - startTime) / duration, 1);
      const easedAmount = amount * amount * (3 - 2 * amount);
      updateTimeline(startProgress + (progress - startProgress) * easedAmount);
      if (amount < 1) {
        window.requestAnimationFrame(frame);
      } else {
        resolve();
      }
    }

    window.requestAnimationFrame(frame);
  });
}

let activeImageIndex = 0;

async function crossfadeImage(url, alt) {
  const outgoingImage = images[activeImageIndex];
  const incomingImageIndex = 1 - activeImageIndex;
  const incomingImage = images[incomingImageIndex];

  incomingImage.src = url;
  incomingImage.alt = alt;
  incomingImage.removeAttribute("aria-hidden");

  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  incomingImage.classList.add("is-visible");
  outgoingImage.classList.remove("is-visible");
  await delay(1200);

  outgoingImage.alt = "";
  outgoingImage.setAttribute("aria-hidden", "true");
  outgoingImage.classList.remove("is-aligned", "is-growing", "outcome__image--clock");
  outgoingImage.style.removeProperty("width");
  outgoingImage.style.removeProperty("height");
  outgoingImage.style.removeProperty("--clock-start-scale");
  activeImageIndex = incomingImageIndex;
}

async function runOutcome(stagePaths) {
  const stageUrls = stagePaths.map((path) => new URL(`./${path}`, import.meta.url).href);
  const preloadedImages = await Promise.all([...clockFrames, ...stageUrls].map(preloadImage));
  const clockImage = preloadedImages[clockFrames.length - 1];
  const firstStageImage = preloadedImages[clockFrames.length];
  const stageScale = outcome.imageScale || 1;
  const stageWidth = images[0].parentElement.clientWidth;
  const stageHeight = stageWidth * (firstStageImage.naturalHeight / firstStageImage.naturalWidth);
  const clockWidth = stageHeight * (clockImage.naturalWidth / clockImage.naturalHeight);
  const initialClockWidth = Math.min(250, Math.max(180, window.innerWidth * 0.25));
  const initialClockScale = initialClockWidth * 0.55 / clockWidth;

  images[0].classList.add("is-aligned");
  images[0].style.width = `${stageWidth}px`;
  images[0].style.height = `${stageHeight}px`;
  images[0].style.setProperty("--clock-start-scale", String(initialClockScale));
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  images[0].classList.remove("is-aligned");
  images[0].classList.add("is-growing");

  if (reducedMotion) {
    images[0].src = clockFrames[4];
  } else {
    for (let cycle = 0; cycle < 5; cycle += 1) {
      const frameDuration = cycle === 4 ? 200 : 300;
      for (let frame = 0; frame < clockFrames.length; frame += 1) {
        images[0].src = clockFrames[frame];
        await delay(frameDuration);
      }
    }
  }

  await new Promise((resolve) => window.setTimeout(resolve, 3000));

  timeline.removeAttribute("aria-hidden");
  timeline.classList.add("is-visible");
  updateTimeline(0);

  for (let index = 0; index < stageUrls.length; index += 1) {
    const fade = crossfadeImage(
      stageUrls[index],
      `Hurst Park in the future, stage ${index + 1} of ${stageUrls.length}`
    );
    const progress = index / (stageUrls.length - 1);
    if (index === 0) {
      await fade;
    } else {
      await Promise.all([fade, animateTimeline(progress, 1600)]);
    }
    await delay(index === 0 ? 900 : 500);
  }

  story.hidden = false;
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  story.classList.add("is-visible");
  backLink.hidden = false;
}
