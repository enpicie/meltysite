import { mountPage } from "../Page.tsx";
import { GetTheGame } from "../pages/GetTheGame.tsx";

// Not a sidebar item, so the sidebar marks nothing here.
mountPage("get", <GetTheGame />);
