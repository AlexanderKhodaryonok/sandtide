import { Walker } from "./Walker";

/**
 * The walker that goes where the MOVE_TEST_UNIT command sends it: a stand-in for the
 * squads and carriers to come, with a mind of its own only in that it finds its own way.
 */
export class TestUnit extends Walker {}
