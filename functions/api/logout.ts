import { handleLogout } from "../lib/login";

export const onRequestGet: PagesFunction = ({ request }) => handleLogout(request);
