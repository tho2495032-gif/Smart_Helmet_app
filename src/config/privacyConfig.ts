/**
 * App-only privacy mode hides alcohol measurements/alerts and continuous GPS.
 * SOS and impact/fall event locations remain available for emergency tracking.
 * Rebuild the Android app after changing this setting.
 */
export const MODE_PRIVATE = 1 as 0 | 1;

export const isPrivateMode = MODE_PRIVATE === 1;
