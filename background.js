chrome.commands.onCommand.addListener((command) => {
  if (command === "open-bookmark") {
    chrome.windows.create({
      url: "https://chatgpt.com/?temporary-chat=true&model=gpt-5-instant",
      type: "popup",
      width: 600,
      height: 1000
    });
  }
});
