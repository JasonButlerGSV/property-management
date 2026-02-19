import { createContext, useContext } from "react";

const noop = () => {};

export const CommandCenterContext = createContext({
  commandCenterOpen: false,
  pendingTasks: [],
  commandHistory: [],
  setCommandHistory: noop,
  openCommandCenter: noop,
  closeCommandCenter: noop,
  toggleCommandCenter: noop,
  runCommandInCenter: noop,
});

export const useCommandCenter = () => useContext(CommandCenterContext);
