// The track tool: a road along a route, a race on it and a driver for it. Pure data and rules; `three-kit/track/three`
// draws the road. It needs no other module: the cars are the host's (the vehicle tool's, or anything with a position,
// a heading and a speed), and so is the physics, which takes the road as a triangle mesh (core's Jolt host: addMesh).
export {createRoute, ROUTE_DEFAULTS} from './route.js';
export {createRibbon, mergeRibbons} from './ribbon.js';
export {createRace, RACE_DEFAULTS, RACE_STATES} from './race.js';
export {createTrackDriver, DRIVER_DEFAULTS} from './driver.js';
export {createRoadPosts, createRoadSections, ROAD_DEFAULTS} from './road.js';
