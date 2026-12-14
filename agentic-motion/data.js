window.PAGE_DATA = {
 "title": "Agentic Programming of Articulated Motion for Video Authoring and Editing",
 "teaser": {
  "label": "Orca & kayaker",
  "scene": "media/teaser_scene.jpg",
  "actor": "media/teaser_actor.jpg",
  "first_frame": "media/teaser_firstframe2.jpg",
  "prompt": "A kayaker in a yellow sea kayak paddles left to right across the choppy sea while an orca's dorsal fin cuts through the water behind him. The orca breaches fully out of the water beside the kayak and crashes back down; the kayak rocks on the wake as the kayaker leans and braces with his paddle flat on the water, then he paddles hard away to the right, head turned back to watch the orca.",
  "placeholder": false,
  "steps": [
   {
    "label": "Initial generation",
    "prompt": "A kayaker in a yellow sea kayak paddles left to right across the choppy sea while an orca's dorsal fin cuts through the water behind him. The orca breaches fully out of the water beside the kayak and crashes back down in a big splash; the kayaker braces with his paddle flat on the water, then idles in place, paddling gently and watching where the orca went down.",
    "program": {
     "kind": "full",
     "code": "import math\nfrom mathutils import Vector, Euler\nimport b3_tools as T\n\n# ---------------------------------------------------------------------------------------------\n# Orca breach beside a yellow sea kayak.  The kayaker is already paddling and the orca's dorsal fin\n# already cutting toward him at frame 1; the orca dives, breaches beside the kayak and crashes down\n# in a big splash while the kayaker braces with his paddle flat on the water.\n# Afterwards he idles in place, paddling gently and watching where the orca went down.\n# Units: metres, seconds.  World: Z up, water plane z = 0, camera at the origin looking along +Y.\n# ---------------------------------------------------------------------------------------------\nsc = bpy.context.scene\nFPS = 24\nCLIP_FRAMES = 168\n\n# ---- camera: frame 1 must reproduce the photo (intrinsics from T.K(), 16:9 crop of the photo) ----\nCAMERA_HEIGHT = 1.43            # m above the water\nHORIZON_ROW_PX = 367            # horizon row in the 16:9 first frame (photo pixels)\n\n# ---- story beats (frames) ----\nLAUNCH_FRAME = 40               # orca leaves the water\nSPLASH_FRAME = 75               # its flank hits the water\nFLIGHT_END_FRAME = 88           # fully under again\nBRACE_FRAME = 73                # kayaker plants a low brace as the orca falls\nBRACE_RELEASE_FRAME = 106       # and lifts the paddle off the water again\n\n# ---- orca (snout +X, 7 m nose to fluke) ----\nORCA_START = Vector((-4.55, 43.0, 0.0))     # fin position in the photo\nORCA_LAUNCH_POINT = Vector((-1.7, 28.0, -0.5))\nFLIGHT_VELOCITY = Vector((1.45, -1.25, 9.0))   # m/s at launch (vertical: apex ~3.6 m)\nGRAVITY = 9.81\nSPLASH_POINT = Vector((0.6, 25.8, 0.0))\n\n# ---- kayak and kayaker ----\nKAYAK_START = Vector((-1.62, 18.3, 0.035))\nKAYAK_HEADING = 0.12\nKAYAK_TRIM_PITCH = -0.073\nCRUISE_CADENCE = 0.60           # paddle stroke cycles per second\nIDLE_CADENCE = 0.25             # gentle strokes after the splash, holding position\nSWELL_ROLL, SWELL_PITCH, SWELL_HEAVE = 0.008, 0.012, 0.018\n# Stroke pose (paddle relative to the kayaker): frame 1 = the photo's pose.  The shaft yaw DEcreases while\n# the left (+X) blade is up and INcreases while it is in the water, so the wet blade always sweeps toward the\n# stern (catch near the feet, pull to the hip) and recovers forward through the air.\nPADDLE_YAW, PADDLE_YAW_SWING = 0.75, 0.45\nPADDLE_TILT = 0.65\nTORSO_TWIST = 0.18              # torso rotates with the paddle\n\n\ndef smooth(u):\n    u = max(0.0, min(1.0, u))\n    return u * u * (3 - 2 * u)\n\n\ndef interp(x, knots):\n    \"\"\"Smoothstep-eased piecewise curve through (x, value) knots.\"\"\"\n    if x <= knots[0][0]:\n        return knots[0][1]\n    for (a, va), (b, vb) in zip(knots, knots[1:]):\n        if a <= x <= b:\n            return va + (vb - va) * smooth((x - a) / (b - a))\n    return knots[-1][1]\n\n\ndef seconds(f):\n    return (f - 1) / FPS\n\n\n# =============================== camera and water ===============================\nK = T.K()\nW, H = T.W, T.H\ncamd = bpy.data.cameras.new('Camera')\ncam = bpy.data.objects.new('Camera', camd)\nsc.collection.objects.link(cam)\nsc.camera = cam\ncamd.sensor_width = 36\ncamd.sensor_fit = 'HORIZONTAL'\ncamd.lens = K[0, 0] * 36 / W\ncamd.shift_x = (W / 2 - K[0, 2]) / W\ncamd.shift_y = (K[1, 2] - H / 2) / W\ncamd.clip_end = 10000\nCAMERA_PITCH = math.atan((HORIZON_ROW_PX - K[1, 2]) / K[1, 1])\ncam.location = (0, 0, CAMERA_HEIGHT)\ncam.rotation_euler = (math.pi / 2 + CAMERA_PITCH, 0, 0)\nbpy.ops.mesh.primitive_plane_add(size=10000, location=(0, 3000, 0))\nbpy.context.object.name = 'SCN_water'\n\n\n# =============================== mesh helpers ===============================\ndef empty(name, parent=None, loc=(0, 0, 0)):\n    o = bpy.data.objects.new(name, None)\n    sc.collection.objects.link(o)\n    o.parent = parent\n    o.location = loc\n    return o\n\n\ndef mesh(name, verts, faces, parent=None):\n    me = bpy.data.meshes.new(name)\n    me.from_pydata(verts, [], faces)\n    me.update()\n    o = bpy.data.objects.new(name, me)\n    sc.collection.objects.link(o)\n    o.parent = parent\n    return o\n\n\ndef ellipsoid(name, loc, scale, parent):\n    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8)\n    o = bpy.context.object\n    o.name, o.parent, o.location, o.scale = name, parent, loc, scale\n    for p in o.data.polygons:\n        p.use_smooth = True\n    return o\n\n\ndef loft(name, rings, parent, n=16):\n    \"\"\"Smooth tube through elliptical rings (x, half-width, half-height, z-offset).\"\"\"\n    vs, fs = [], []\n    for x, ry, rz, z in rings:\n        for j in range(n):\n            a = 2 * math.pi * j / n\n            vs.append((x, ry * math.cos(a), z + rz * math.sin(a)))\n    for i in range(len(rings) - 1):\n        for j in range(n):\n            a, b = i * n + j, i * n + (j + 1) % n\n            fs.append((a, b, b + n, a + n))\n    fs += [tuple(range(n - 1, -1, -1)), tuple((len(rings) - 1) * n + j for j in range(n))]\n    o = mesh(name, vs, fs, parent)\n    for p in o.data.polygons:\n        p.use_smooth = True\n    return o\n\n\ndef plate(name, pts, thick, axis, parent):\n    \"\"\"Extrude a flat outline by `thick` along `axis` (fins, flukes).\"\"\"\n    vs = []\n    for s in (-1, 1):\n        for p in pts:\n            q = list(p)\n            q[axis] += s * thick / 2\n            vs.append(q)\n    n = len(pts)\n    fs = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]\n    return mesh(name, vs, fs, parent)\n\n\ndef align(o, a, b, r):\n    a, b = Vector(a), Vector(b)\n    o.location = (a + b) / 2\n    o.rotation_mode = 'QUATERNION'\n    o.rotation_quaternion = (b - a).to_track_quat('Z', 'Y')\n    o.scale = (r, r, (b - a).length / 2)\n\n\ndef rod(name, a, b, r, parent):\n    o = ellipsoid(name, (0, 0, 0), (r, r, 1), parent)\n    align(o, a, b, r)\n    return o\n\n\n# =============================== orca ===============================\norca = empty('ACT_orca_root')\norca.location = ORCA_START\nbody = loft('ACT_orca_body', [(-2.0, .36, .42, 0), (-1.4, .65, .77, 0), (-.5, .83, 1.0, 0), (.5, .84, 1.04, 0),\n                              (1.4, .73, .87, 0), (2.25, .55, .61, -.07), (2.65, .3, .35, -.10), (2.75, .05, .08, -.13)], orca)\ntail = empty('ACT_orca_bodyflex', orca, (-1.65, 0, 0))\ntailstock = loft('ACT_orca_tailstock', [(-1.85, .15, .18, 0), (-1.3, .24, .30, 0), (-.6, .40, .48, 0), (.2, .49, .57, 0)], tail)\nfluke = empty('ACT_orca_fluke_joint', tail, (-1.8, 0, 0))\nfluke_mesh = plate('ACT_orca_fluke', [(.20, 0, 0), (.1, .55, 0), (-.3, 1.4, -.04), (-.8, 1.6, -.10), (-.55, .35, 0), (-.35, 0, 0),\n                                      (-.55, -.35, 0), (-.8, -1.6, -.1), (-.3, -1.4, -.04), (.1, -.55, 0)], .16, 2, fluke)\ndorsal = plate('ACT_orca_dorsal', [(-1.6, 0, .68), (-.25, 0, .95), (-.68, 0, 1.48), (-1.12, 0, 2.6), (-1.28, 0, 3.00),\n                                   (-1.43, 0, 3.12), (-1.5, 0, 3.0), (-1.40, 0, 1.43)], .18, 1, orca)\nfor v in dorsal.data.vertices:          # rounded, slightly taller tip to match the photo's fin silhouette\n    if v.co.z > 1:\n        v.co.z += .15 * (v.co.z - 1) / 2.12\npectorals = []\nfor s in (-1, 1):\n    p = empty('ACT_orca_pectoral_joint_%d' % s, orca, (1.05, s * .65, -.42))\n    plate('ACT_orca_pectoral_%d' % s, [(.25, 0, 0), (.08, s * .65, -.3), (-.5, s * 1.4, -.60), (-1.0, s * 1.5, -.65),\n                                       (-1.14, s * 1.10, -.52), (-.64, s * .3, -.12)], .19, 2, p)\n    pectorals.append(p)\ntail.rotation_euler.y = -.10\n\n# =============================== kayak and kayaker ===============================\nkayak = empty('ACT_prop_kayak')\nkayak.location = KAYAK_START\nkayak.rotation_euler = (0, KAYAK_TRIM_PITCH, KAYAK_HEADING)\nhull = loft('ACT_prop_seakayak', [(-2.9, .02, .05, .03), (-2.6, .19, .13, 0), (-1.7, .31, .16, 0), (-.5, .36, .19, .015),\n                                  (.65, .33, .18, .025), (1.7, .23, .16, .12), (2.5, .13, .10, .30), (2.85, .008, .03, .47)], kayak)\nfor v in hull.data.vertices:            # longer stern, as in the photo\n    if v.co.x < -.5:\n        v.co.x -= .23 * (-v.co.x - .5) / 2.4\nellipsoid('ACT_prop_cockpit', (-.3, 0, .18), (.57, .33, .07), kayak)\nfor x in (-1.55, 1.25):\n    ellipsoid('ACT_prop_hatch_%s' % x, (x, 0, .19 if x < 0 else .25), (.31, .22, .026), kayak)\nkayaker = empty('ACT_kayaker_root', kayak, (-.04, 0, .22))\ntorso = empty('ACT_kayaker_torso_joint', kayaker)\nellipsoid('ACT_kayaker_jacket', (0, 0, .3), (.22, .27, .37), torso)\nhead = empty('ACT_kayaker_head_joint', torso, (.04, 0, .68))\nellipsoid('ACT_kayaker_face', (.025, 0, .08), (.12, .125, .16), head)\nellipsoid('ACT_kayaker_helmet', (0, 0, .16), (.155, .15, .13), head)\nellipsoid('ACT_kayaker_nose', (.143, 0, .08), (.057, .052, .053), head)\npaddle = empty('ACT_kayaker_paddle_joint', kayaker)\nrod('ACT_kayaker_paddle_shaft', (-1.1, 0, 0), (1.1, 0, 0), .017, paddle)\nfor s in (-1, 1):\n    ellipsoid('ACT_kayaker_paddle_blade_%d' % s, (s * 1.15, 0, 0), (.35, .125, .026), paddle)\npaddle.scale = (.80, 1, 1)\narms = []\nfor s in (-1, 1):\n    arms.append((s, rod('ACT_kayaker_upperarm_%d' % s, (0, 0, 0), (.2, 0, 0), .09, torso),\n                 rod('ACT_kayaker_forearm_%d' % s, (0, 0, 0), (.2, 0, 0), .07, torso),\n                 ellipsoid('ACT_kayaker_hand_%d' % s, (0, 0, 0), (.065, .06, .065), torso)))\n\nUPPER_ARM, FOREARM = .36, .34\n\n\ndef pose_arms():\n    \"\"\"Two-bone IK: both hands on the paddle shaft grips.\"\"\"\n    bpy.context.view_layer.update()\n    for s, up, fore, hand in arms:\n        grip = torso.matrix_world.inverted() @ (paddle.matrix_world @ Vector((s * .39, 0, 0)))\n        shoulder = Vector((0, s * .23, .51))\n        d = grip - shoulder\n        D, u = d.length, d.normalized()\n        a = (UPPER_ARM ** 2 - FOREARM ** 2 + D ** 2) / (2 * max(D, .001))\n        h = math.sqrt(max(0, UPPER_ARM ** 2 - a * a))\n        pole = Vector((-.35, s * .6, -.5))\n        pole = (pole - u * pole.dot(u)).normalized()\n        elbow = shoulder + a * u + h * pole\n        align(up, shoulder, elbow, .09)\n        align(fore, elbow, grip, .066)\n        hand.location = grip\n\n\n\n# =============================== splash (low-poly, no particles) ===============================\n# A row of tall spray plumes along the orca's body line plus a foam patch that spreads and lingers.\n# Plume: (offset along the body, offset across, peak height, width, delay in s)\nSPLASH_PLUMES = [(-2.4, .3, 2.6, .55, .06), (-1.5, -.4, 3.6, .70, .02), (-.6, .5, 4.4, .85, 0), (.3, -.3, 4.8, .90, 0),\n                 (1.2, .4, 4.0, .80, .03), (2.1, -.2, 3.0, .65, .07), (2.8, .3, 2.0, .50, .10)]\nSPLASH_SCALE = 1.0             # overall size of the crash splash\nSPLASH_LEAD_FRAMES = 2         # water starts to heave just before the flank hits\nSPLASH_HEADING = -.32          # the orca's body line at the crash\nFOAM_RADIUS = Vector((3.4, 2.2))\nplumes = [ellipsoid('SCN_splash_plume_%d' % i, (0, 0, 0), (1, 1, 1), None) for i in range(len(SPLASH_PLUMES))]\nfoam = ellipsoid('SCN_splash_foam', (0, 0, 0), (1, 1, 1), None)\n\n\ndef plume_rise(age):\n    \"\"\"0 -> 1 -> 0 over ~1.3 s: fast up-throw, slower collapse.\"\"\"\n    if age <= 0:\n        return 0.0\n    return math.sin(min(1.0, age / 1.3) * math.pi) ** .7 * math.exp(-.8 * age)\n\n\ndef place_splash(f):\n    age0 = (f - SPLASH_FRAME + SPLASH_LEAD_FRAMES) / FPS\n    along = Vector((math.cos(SPLASH_HEADING), math.sin(SPLASH_HEADING), 0))\n    across = Vector((-along.y, along.x, 0))\n    for o, (da, dc, height, width, delay) in zip(plumes, SPLASH_PLUMES):\n        h = height * SPLASH_SCALE * plume_rise(age0 - delay)\n        o.location = SPLASH_POINT + (along * da + across * dc) * SPLASH_SCALE\n        w = width * SPLASH_SCALE * (1 + .5 * max(0.0, age0))\n        o.scale = (w, w, max(h, .001))\n        o.hide_render = h < .05\n    spread = 1 - math.exp(-max(0.0, age0) / .35)\n    foam.location = SPLASH_POINT\n    foam.rotation_euler = (0, 0, SPLASH_HEADING)\n    foam.scale = (FOAM_RADIUS.x * SPLASH_SCALE * (.6 + .6 * spread), FOAM_RADIUS.y * SPLASH_SCALE * (.6 + .6 * spread),\n                  max(.001, .35 * SPLASH_SCALE * spread * math.exp(-max(0.0, age0) / .7)))\n    foam.hide_render = age0 <= 0 or foam.scale.z < .08\n    return plumes + [foam]\n\n\n\n# =============================== orca breach ===============================\ndef orca_pose(f):\n    \"\"\"Orca root location, (roll, pitch, heading) and swim effort at frame f.\"\"\"\n    if f <= LAUNCH_FRAME:                                     # fin cutting toward the kayak, then the dive\n        u = (f - 1) / (LAUNCH_FRAME - 1)\n        uu = .5 * u + .5 * u * u * (2 - u)                    # already swimming at frame 1, accelerating\n        p = ORCA_START.lerp(ORCA_LAUNCH_POINT, uu)\n        z = interp(f, [(1, -.01), (16, -.05), (29, -1.25), (36, -1.5), (LAUNCH_FRAME, ORCA_LAUNCH_POINT.z)])\n        pitch = interp(f, [(1, .01), (21, .04), (30, .19), (LAUNCH_FRAME, -.80)])\n        heading = interp(f, [(1, -.08), (13, -.18), (32, -.50), (LAUNCH_FRAME, -.32)])\n        return Vector((p.x, p.y, z)), (0.0, pitch, heading)\n    if f <= FLIGHT_END_FRAME:                                 # ballistic breach, rolling onto its side\n        q = (f - LAUNCH_FRAME) / FPS\n        p = ORCA_LAUNCH_POINT + FLIGHT_VELOCITY * q\n        p.z -= .5 * GRAVITY * q * q\n        pitch = interp(f, [(LAUNCH_FRAME, -.80), (61, -.05), (73, .20), (FLIGHT_END_FRAME, .48)])\n        roll = interp(f, [(LAUNCH_FRAME, 0), (61, .18), (77, .9), (FLIGHT_END_FRAME, 1.1)])\n        return p, (roll, pitch, -.32)\n    q = (f - FLIGHT_END_FRAME) / FPS                          # under water: glides off, rights itself\n    end = ORCA_LAUNCH_POINT + FLIGHT_VELOCITY * ((FLIGHT_END_FRAME - LAUNCH_FRAME) / FPS)\n    z = interp(f, [(FLIGHT_END_FRAME, -2.12), (101, -4.0), (135, -2.9), (CLIP_FRAMES, -2.8)])\n    return Vector((end.x + .42 * q, end.y + .6 * q, z)), (interp(f, [(FLIGHT_END_FRAME, 1.1), (114, 0)]), .12, .25)\n\n\ndef orca_swim_effort(f):\n    return interp(f, [(1, 3), (24, 7), (LAUNCH_FRAME, 9), (73, 3), (94, 1.8), (CLIP_FRAMES, .5)])\n\n\n# =============================== kayaker behaviour ===============================\ndef boat_speed(f):\n    \"\"\"Cruise, slows while he watches and braces, then drifts almost in place.\"\"\"\n    return interp(f, [(1, .42), (59, .40), (79, .18), (101, .10), (CLIP_FRAMES, .05)])\n\n\ndef brace_weight(f):\n    \"\"\"Low brace with the paddle flat on the water: from just before the crash until it has passed.\"\"\"\n    return smooth((f - BRACE_FRAME) / 10) * (1 - smooth((f - BRACE_RELEASE_FRAME) / 10))\n\n\ndef paddle_cadence(f):\n    brace = brace_weight(f)\n    idle = smooth((f - BRACE_FRAME) / 10)\n    return (CRUISE_CADENCE + (IDLE_CADENCE - CRUISE_CADENCE) * idle) * (1 - brace)\n\n\ndef watch_orca_weight(f):\n    return smooth((f - 45) / 13)\n\n\ndef key(o, f):\n    for path in ('location', 'rotation_euler', 'scale'):\n        o.keyframe_insert(data_path=path, frame=f)\n    if o.rotation_mode == 'QUATERNION':\n        o.keyframe_insert(data_path='rotation_quaternion', frame=f)\n\n\ndef stroke_pose(stroke):\n    \"\"\"Paddle location/rotation (kayaker frame) and torso yaw for stroke phase `stroke`.\"\"\"\n    yaw = PADDLE_YAW - PADDLE_YAW_SWING * math.sin(stroke)\n    tilt = -PADDLE_TILT * math.cos(stroke)                    # left (+X) blade down when cos(stroke) < 0\n    torso_yaw = -TORSO_TWIST * math.sin(stroke)\n    return Vector((.48, 0, .52)), Euler((0, tilt, yaw)), torso_yaw\n\n\ndef brace_pose():\n    \"\"\"Paddle flat on the water off the kayak's right side, world-level despite the roll.\"\"\"\n    bpy.context.view_layer.update()\n    target = kayak.matrix_world @ Vector((.20, -.58, 0))\n    target.z = .065\n    loc = kayaker.matrix_world.inverted() @ target\n    rot = (kayaker.matrix_world.to_quaternion().inverted() @ Euler((0, 0, .20)).to_quaternion()).to_euler()\n    return loc, rot\n\n\n# =============================== animate ===============================\ntravel, stroke, tail_phase = 0.0, 0.0, 0.0\nblade_log = []\nfor f in range(1, CLIP_FRAMES + 1):\n    t = seconds(f)\n    # ---- orca ----\n    loc, (roll, pitch, heading) = orca_pose(f)\n    orca.location = loc\n    orca.rotation_euler = (roll, pitch, heading)\n    tail_phase += 2 * math.pi * max(.3, .26 * orca_swim_effort(f) / 1.4) / FPS\n    amp = interp(f, [(1, .14), (25, .26), (LAUNCH_FRAME, .30), (50, .1), (76, .15), (94, .25), (CLIP_FRAMES, .12)])\n    tail.rotation_euler.y = -.10 + amp * math.sin(tail_phase - 1.8)\n    fluke.rotation_euler.y = amp * 1.55 * math.sin(tail_phase - 2.9)\n    for s, fin in zip((-1, 1), pectorals):\n        fin.rotation_euler.x = s * (.10 * math.sin(tail_phase - .6) +\n                                    interp(f, [(1, 0), (42, -.28), (61, -.40), (83, .25), (107, 0)]))\n    # ---- kayak ----\n    if f > 1:\n        travel += boat_speed(f) / FPS\n    kayak.location = KAYAK_START + Vector((1, .12, 0)) * travel \\\n        + Vector((0, 0, SWELL_HEAVE * math.sin(t * 3)))\n    kayak.rotation_euler = (SWELL_ROLL * math.sin(t * 3), KAYAK_TRIM_PITCH + SWELL_PITCH * math.sin(t * 2), KAYAK_HEADING)\n    # ---- kayaker ----\n    if f > 1:\n        stroke += 2 * math.pi * paddle_cadence(f) / FPS\n    brace = brace_weight(f)\n    p_loc, p_rot, torso_yaw = stroke_pose(stroke)\n    torso.rotation_euler = (-.21 * brace, .06 * math.sin(stroke), torso_yaw - .25 * brace)\n    paddle.location = p_loc\n    paddle.rotation_euler = p_rot\n    if brace > 0:\n        b_loc, b_rot = brace_pose()\n        paddle.location = p_loc.lerp(b_loc, brace)\n        paddle.rotation_euler = p_rot.to_quaternion().slerp(b_rot.to_quaternion(), brace).to_euler()\n    bpy.context.view_layer.update()\n    look = watch_orca_weight(f)\n    if look > 0:\n        target = torso.matrix_world.inverted() @ Vector((loc.x, loc.y, max(.7, loc.z)))\n        head.rotation_euler = (0, 0, look * math.atan2(target.y - head.location.y, target.x - head.location.x))\n    else:\n        head.rotation_euler = (0, 0, .08 * math.sin(t))\n    pose_arms()\n    bpy.context.view_layer.update()\n    blade = min((paddle.matrix_world @ Vector((s * 1.15, 0, 0)) for s in (-1, 1)), key=lambda v: v.z)\n    if brace < .05:                       # stroking (not bracing)\n        blade_log.append((f, (kayak.matrix_world.inverted() @ blade).x, blade.z))\n    for o in (kayak, orca, tail, fluke, *pectorals, torso, head, paddle):\n        key(o, f)\n    for s, up, fore, hand in arms:\n        for o in (up, fore, hand):\n            key(o, f)\n    # ---- splash ----\n    for o in place_splash(f):\n        o.keyframe_insert(data_path='hide_render', frame=f)\n        key(o, f)\n\nfor o in bpy.data.objects:\n    if o.animation_data and o.animation_data.action:\n        for fc in o.animation_data.action.fcurves:\n            for k in fc.keyframe_points:\n                k.interpolation = 'CONSTANT' if fc.data_path == 'hide_render' else 'LINEAR'\n\n# =============================== checks ===============================\norca_parts = [body, tailstock, fluke_mesh, dorsal]\nfor f in (1, LAUNCH_FRAME, 62, SPLASH_FRAME, FLIGHT_END_FRAME, 120, CLIP_FRAMES):\n    sc.frame_set(f)\n    bpy.context.view_layer.update()\n    zs = [(o.matrix_world @ v.co).z for o in orca_parts for v in o.data.vertices]\n    print('f%3d orca root %s z[%.2f, %.2f]  kayak %s' % (f, tuple(round(c, 2) for c in orca.location), min(zs), max(zs),\n                                                       tuple(round(c, 2) for c in kayak.location)))\n# the working (low, at the water) blade must sweep toward the stern (kayak -X) relative to the kayak\nWATERLINE_BLADE_Z = .35          # blade centre this low = in the water for the clay paddle\nwet = [(f, x) for f, x, z in blade_log if z < WATERLINE_BLADE_Z]\nback = sum(1 for (f0, x0), (f1, x1) in zip(wet, wet[1:]) if f1 == f0 + 1 and x1 < x0)\nfwd = sum(1 for (f0, x0), (f1, x1) in zip(wet, wet[1:]) if f1 == f0 + 1 and x1 > x0)\nprint('low-blade frames sweeping back %d / forward %d (blade z %.2f..%.2f)' % (back, fwd, min(b[2] for b in blade_log), max(b[2] for b in blade_log)))\nprint('kayak travel %.2f m' % travel)\nsc.frame_set(1)"
    },
    "motion_ref": "media/teaser_v1_mref.mp4",
    "video": "media/teaser_v1_video.mp4"
   },
   {
    "label": "Edit 1",
    "instruction": "After the big splash, the kayak rocks slightly, and then the person rows away from the orca to the right.",
    "program": {
     "kind": "diff",
     "code": "--- v1/program.py\n+++ v2/program.py\n@@ -6,7 +6,8 @@\n # Orca breach beside a yellow sea kayak.  The kayaker is already paddling and the orca's dorsal fin\n # already cutting toward him at frame 1; the orca dives, breaches beside the kayak and crashes down\n # in a big splash while the kayaker braces with his paddle flat on the water.\n-# Afterwards he idles in place, paddling gently and watching where the orca went down.\n+# After the big splash the kayak rocks on the wake, then the kayaker paddles hard away to the right,\n+# head turned back toward the orca.\n # Units: metres, seconds.  World: Z up, water plane z = 0, camera at the origin looking along +Y.\n # ---------------------------------------------------------------------------------------------\n sc = bpy.context.scene\n@@ -23,6 +24,9 @@\n FLIGHT_END_FRAME = 88           # fully under again\n BRACE_FRAME = 73                # kayaker plants a low brace as the orca falls\n BRACE_RELEASE_FRAME = 106       # and lifts the paddle off the water again\n+WAKE_ARRIVAL_FRAME = 93         # the crash wave reaches the kayak\n+GETAWAY_FRAME = 107             # he digs in and sprints away\n+GETAWAY_END_FRAME = 153         # coasts to a stop\n \n # ---- orca (snout +X, 7 m nose to fluke) ----\n ORCA_START = Vector((-4.55, 43.0, 0.0))     # fin position in the photo\n@@ -36,7 +40,6 @@\n KAYAK_HEADING = 0.12\n KAYAK_TRIM_PITCH = -0.073\n CRUISE_CADENCE = 0.60           # paddle stroke cycles per second\n-IDLE_CADENCE = 0.25             # gentle strokes after the splash, holding position\n SWELL_ROLL, SWELL_PITCH, SWELL_HEAVE = 0.008, 0.012, 0.018\n # Stroke pose (paddle relative to the kayaker): frame 1 = the photo's pose.  The shaft yaw DEcreases while\n # the left (+X) blade is up and INcreases while it is in the water, so the wet blade always sweeps toward the\n@@ -45,6 +48,18 @@\n PADDLE_TILT = 0.65\n TORSO_TWIST = 0.18              # torso rotates with the paddle\n \n+# ---- wake rocking ----\n+ROCK_AMPLITUDE = 0.31           # rad, initial roll kick\n+ROCK_DECAY = 1.5                # 1/s\n+ROCK_RATE = 10.0                # rad/s\n+BRACE_LEAN = 0.95               # the kayaker leans against the roll\n+\n+# ---- getaway ----\n+GETAWAY_SPEED_MPS = 1.25        # boat speed when sprinting away (then 1.15 as he settles into it)\n+GETAWAY_CADENCE_BOOST = 0.60    # extra stroke cycles per second while sprinting\n+POWER_LEAN = 0.14               # forward lean while sprinting\n+POWER_TWIST = 0.13              # extra torso rotation per stroke while sprinting\n+\n \n def smooth(u):\n     u = max(0.0, min(1.0, u))\n@@ -303,8 +318,9 @@\n \n # =============================== kayaker behaviour ===============================\n def boat_speed(f):\n-    \"\"\"Cruise, slows while he watches and braces, then drifts almost in place.\"\"\"\n-    return interp(f, [(1, .42), (59, .40), (79, .18), (101, .10), (CLIP_FRAMES, .05)])\n+    \"\"\"Cruise, slows while he watches and braces, sprint away after the wake, coast to a stop.\"\"\"\n+    return interp(f, [(1, .42), (59, .40), (79, .18), (101, .10), (GETAWAY_FRAME + 8, GETAWAY_SPEED_MPS),\n+                      (GETAWAY_FRAME + 29, GETAWAY_SPEED_MPS * .92), (GETAWAY_END_FRAME, 0), (CLIP_FRAMES, 0)])\n \n \n def brace_weight(f):\n@@ -312,10 +328,22 @@\n     return smooth((f - BRACE_FRAME) / 10) * (1 - smooth((f - BRACE_RELEASE_FRAME) / 10))\n \n \n+def sprint_weight(f):\n+    return smooth((f - GETAWAY_FRAME) / 9)\n+\n+\n+def wake_rocking(f):\n+    \"\"\"Kayak roll from the crash wave: a decaying oscillation from the wake arrival.\"\"\"\n+    if f < WAKE_ARRIVAL_FRAME:\n+        return 0.0\n+    age = (f - WAKE_ARRIVAL_FRAME) / FPS\n+    return ROCK_AMPLITUDE * math.exp(-ROCK_DECAY * age) * math.sin(ROCK_RATE * age)\n+\n+\n def paddle_cadence(f):\n     brace = brace_weight(f)\n-    idle = smooth((f - BRACE_FRAME) / 10)\n-    return (CRUISE_CADENCE + (IDLE_CADENCE - CRUISE_CADENCE) * idle) * (1 - brace)\n+    winding_down = 1 - .85 * smooth((f - (GETAWAY_END_FRAME - 7)) / 11)\n+    return (CRUISE_CADENCE + GETAWAY_CADENCE_BOOST * sprint_weight(f)) * (1 - brace) * winding_down\n \n \n def watch_orca_weight(f):\n@@ -329,11 +357,11 @@\n         o.keyframe_insert(data_path='rotation_quaternion', frame=f)\n \n \n-def stroke_pose(stroke):\n-    \"\"\"Paddle location/rotation (kayaker frame) and torso yaw for stroke phase `stroke`.\"\"\"\n+def stroke_pose(stroke, power):\n+    \"\"\"Paddle location/rotation (kayaker frame) and torso yaw for stroke phase `stroke`; power = 0..1 sprint.\"\"\"\n     yaw = PADDLE_YAW - PADDLE_YAW_SWING * math.sin(stroke)\n     tilt = -PADDLE_TILT * math.cos(stroke)                    # left (+X) blade down when cos(stroke) < 0\n-    torso_yaw = -TORSO_TWIST * math.sin(stroke)\n+    torso_yaw = -(TORSO_TWIST + POWER_TWIST * power) * math.sin(stroke)\n     return Vector((.48, 0, .52)), Euler((0, tilt, yaw)), torso_yaw\n \n \n@@ -366,15 +394,18 @@\n     # ---- kayak ----\n     if f > 1:\n         travel += boat_speed(f) / FPS\n+    rock = wake_rocking(f)\n     kayak.location = KAYAK_START + Vector((1, .12, 0)) * travel \\\n         + Vector((0, 0, SWELL_HEAVE * math.sin(t * 3)))\n-    kayak.rotation_euler = (SWELL_ROLL * math.sin(t * 3), KAYAK_TRIM_PITCH + SWELL_PITCH * math.sin(t * 2), KAYAK_HEADING)\n+    kayak.rotation_euler = (rock + SWELL_ROLL * math.sin(t * 3), KAYAK_TRIM_PITCH + SWELL_PITCH * math.sin(t * 2) + .2 * rock,\n+                            KAYAK_HEADING)\n     # ---- kayaker ----\n     if f > 1:\n         stroke += 2 * math.pi * paddle_cadence(f) / FPS\n-    brace = brace_weight(f)\n-    p_loc, p_rot, torso_yaw = stroke_pose(stroke)\n-    torso.rotation_euler = (-.21 * brace, .06 * math.sin(stroke), torso_yaw - .25 * brace)\n+    brace, sprint = brace_weight(f), sprint_weight(f)\n+    p_loc, p_rot, torso_yaw = stroke_pose(stroke, sprint)\n+    torso.rotation_euler = (-.21 * brace - BRACE_LEAN * rock, POWER_LEAN * sprint + .06 * math.sin(stroke),\n+                            torso_yaw - .25 * brace)\n     paddle.location = p_loc\n     paddle.rotation_euler = p_rot\n     if brace > 0:"
    },
    "motion_ref": "media/teaser_v2_mref.mp4",
    "video": "media/teaser_v2_video.mp4"
   },
   {
    "label": "Edit 2: semantic sliders",
    "instruction": "Add sliders for orca jump height and kayak getaway speed. For high jumps, add a slight cinematic zoom/pan up that follows the orca, then pans back down; for faster getaways, pan the camera to the right to follow the kayak.",
    "program": {
     "kind": "diff",
     "code": "--- v2/program.py\n+++ v3/program.py\n@@ -1,4 +1,5 @@\n import math\n+import os\n from mathutils import Vector, Euler\n import b3_tools as T\n \n@@ -8,9 +9,26 @@\n # in a big splash while the kayaker braces with his paddle flat on the water.\n # After the big splash the kayak rocks on the wake, then the kayaker paddles hard away to the right,\n # head turned back toward the orca.\n+# Sliders: JUMP_HEIGHT (orca apex height) and GETAWAY_SPEED (x the base getaway speed), env-overridable,\n+# e.g. JUMP_HEIGHT=6.5 GETAWAY_SPEED=2.4.  The crash stays on SPLASH_FRAME for every jump height (higher\n+# jumps launch earlier), so every combination is in sync from the splash on; the clip length is fixed.\n+# The camera follows the action: a slight tilt/zoom up with high jumps, a pan right with fast getaways.\n # Units: metres, seconds.  World: Z up, water plane z = 0, camera at the origin looking along +Y.\n # ---------------------------------------------------------------------------------------------\n sc = bpy.context.scene\n+\n+# ---- semantic sliders (4 pre-rendered values each) ----\n+JUMP_HEIGHT_VALUES = [2.5, 3.6, 5.0, 6.5]        # orca centre height above the water at the apex (m)\n+GETAWAY_SPEED_VALUES = [0.6, 1.0, 1.6, 2.4]      # x the base getaway speed\n+JUMP_HEIGHT = float(os.environ.get('JUMP_HEIGHT', JUMP_HEIGHT_VALUES[1]))\n+GETAWAY_SPEED = float(os.environ.get('GETAWAY_SPEED', GETAWAY_SPEED_VALUES[1]))\n+\n+\n+def slider_strength(value, values):\n+    \"\"\"0 at the slider's lowest value, 1 at its highest.\"\"\"\n+    return max(0.0, min(1.0, (value - values[0]) / (values[-1] - values[0])))\n+\n+\n FPS = 24\n CLIP_FRAMES = 168\n \n@@ -19,9 +37,7 @@\n HORIZON_ROW_PX = 367            # horizon row in the 16:9 first frame (photo pixels)\n \n # ---- story beats (frames) ----\n-LAUNCH_FRAME = 40               # orca leaves the water\n-SPLASH_FRAME = 75               # its flank hits the water\n-FLIGHT_END_FRAME = 88           # fully under again\n+SPLASH_FRAME = 75               # the orca's flank hits the water (fixed for every jump height)\n BRACE_FRAME = 73                # kayaker plants a low brace as the orca falls\n BRACE_RELEASE_FRAME = 106       # and lifts the paddle off the water again\n WAKE_ARRIVAL_FRAME = 93         # the crash wave reaches the kayak\n@@ -31,9 +47,32 @@\n # ---- orca (snout +X, 7 m nose to fluke) ----\n ORCA_START = Vector((-4.55, 43.0, 0.0))     # fin position in the photo\n ORCA_LAUNCH_POINT = Vector((-1.7, 28.0, -0.5))\n-FLIGHT_VELOCITY = Vector((1.45, -1.25, 9.0))   # m/s at launch (vertical: apex ~3.6 m)\n GRAVITY = 9.81\n-SPLASH_POINT = Vector((0.6, 25.8, 0.0))\n+ENTRY_HEIGHT = 2.19             # orca centre height when its rolled flank hits the water\n+UNDER_DEPTH = -2.12             # centre depth when the breach is fully back under\n+LAUNCH_SPEED = math.sqrt(2 * GRAVITY * (JUMP_HEIGHT - ORCA_LAUNCH_POINT.z))\n+FLIGHT_VELOCITY = Vector((1.45, -1.25, LAUNCH_SPEED))   # m/s at launch\n+\n+\n+def time_to_height(z):\n+    \"\"\"Seconds after launch at which the falling orca centre passes height z.\"\"\"\n+    return (LAUNCH_SPEED + math.sqrt(LAUNCH_SPEED ** 2 - 2 * GRAVITY * (z - ORCA_LAUNCH_POINT.z))) / GRAVITY\n+\n+\n+LAUNCH_FRAME = SPLASH_FRAME - time_to_height(ENTRY_HEIGHT) * FPS     # higher jump = earlier launch\n+FLIGHT_END_FRAME = LAUNCH_FRAME + time_to_height(UNDER_DEPTH) * FPS\n+APEX_FRAME = LAUNCH_FRAME + LAUNCH_SPEED / GRAVITY * FPS\n+ENTRY_POINT = ORCA_LAUNCH_POINT + FLIGHT_VELOCITY.xy.to_3d() * time_to_height(ENTRY_HEIGHT)\n+SPLASH_POINT = Vector((ENTRY_POINT.x + .19, ENTRY_POINT.y - .38, 0.0))\n+\n+\n+def approach_frame(fraction):\n+    \"\"\"Frame at this fraction of the approach (frame 1 -> launch), so the dive scales with the launch time.\"\"\"\n+    return 1 + fraction * (LAUNCH_FRAME - 1)\n+\n+\n+def flight_frame(fraction):\n+    return LAUNCH_FRAME + fraction * (FLIGHT_END_FRAME - LAUNCH_FRAME)\n \n # ---- kayak and kayaker ----\n KAYAK_START = Vector((-1.62, 18.3, 0.035))\n@@ -55,11 +94,22 @@\n BRACE_LEAN = 0.95               # the kayaker leans against the roll\n \n # ---- getaway ----\n-GETAWAY_SPEED_MPS = 1.25        # boat speed when sprinting away (then 1.15 as he settles into it)\n-GETAWAY_CADENCE_BOOST = 0.60    # extra stroke cycles per second while sprinting\n+BASE_GETAWAY_SPEED_MPS = 1.25   # boat speed when sprinting away at GETAWAY_SPEED = 1\n+BASE_GETAWAY_CADENCE = 1.20     # stroke cycles per second when sprinting at GETAWAY_SPEED = 1\n+GETAWAY_SPEED_MPS = BASE_GETAWAY_SPEED_MPS * GETAWAY_SPEED\n+GETAWAY_CADENCE_BOOST = BASE_GETAWAY_CADENCE * min(math.sqrt(GETAWAY_SPEED), 1.4) - CRUISE_CADENCE\n POWER_LEAN = 0.14               # forward lean while sprinting\n POWER_TWIST = 0.13              # extra torso rotation per stroke while sprinting\n \n+# ---- cinematic camera that follows the action (none at the lowest slider values) ----\n+JUMP_FOLLOW_STRENGTH = slider_strength(JUMP_HEIGHT, JUMP_HEIGHT_VALUES)\n+GETAWAY_FOLLOW_STRENGTH = slider_strength(GETAWAY_SPEED, GETAWAY_SPEED_VALUES)\n+JUMP_FOLLOW_TILT_MAX = math.radians(6.5)   # tilt up at the apex of the highest jump\n+JUMP_FOLLOW_ZOOM_MAX = 0.025               # +2.5% focal length at the apex of the highest jump\n+JUMP_FOLLOW_LEAD_FRAMES = 6                # aim slightly ahead of the orca so it never leaves the top\n+GETAWAY_PAN_FOLLOW = 0.90                  # share of the kayak's bearing change the pan takes up (fastest)\n+CAMERA_SPRING_HZ = 1.1                     # critically damped follow: eases in and out, no jerks\n+\n \n def smooth(u):\n     u = max(0.0, min(1.0, u))\n@@ -253,7 +303,7 @@\n # Plume: (offset along the body, offset across, peak height, width, delay in s)\n SPLASH_PLUMES = [(-2.4, .3, 2.6, .55, .06), (-1.5, -.4, 3.6, .70, .02), (-.6, .5, 4.4, .85, 0), (.3, -.3, 4.8, .90, 0),\n                  (1.2, .4, 4.0, .80, .03), (2.1, -.2, 3.0, .65, .07), (2.8, .3, 2.0, .50, .10)]\n-SPLASH_SCALE = 1.0             # overall size of the crash splash\n+SPLASH_SCALE = math.sqrt(JUMP_HEIGHT / 3.6)   # higher jumps crash harder\n SPLASH_LEAD_FRAMES = 2         # water starts to heave just before the flank hits\n SPLASH_HEADING = -.32          # the orca's body line at the crash\n FOAM_RADIUS = Vector((3.4, 2.2))\n@@ -295,25 +345,26 @@\n         u = (f - 1) / (LAUNCH_FRAME - 1)\n         uu = .5 * u + .5 * u * u * (2 - u)                    # already swimming at frame 1, accelerating\n         p = ORCA_START.lerp(ORCA_LAUNCH_POINT, uu)\n-        z = interp(f, [(1, -.01), (16, -.05), (29, -1.25), (36, -1.5), (LAUNCH_FRAME, ORCA_LAUNCH_POINT.z)])\n-        pitch = interp(f, [(1, .01), (21, .04), (30, .19), (LAUNCH_FRAME, -.80)])\n-        heading = interp(f, [(1, -.08), (13, -.18), (32, -.50), (LAUNCH_FRAME, -.32)])\n+        A = approach_frame\n+        z = interp(f, [(1, -.01), (A(.385), -.05), (A(.718), -1.25), (A(.897), -1.5), (LAUNCH_FRAME, ORCA_LAUNCH_POINT.z)])\n+        pitch = interp(f, [(1, .01), (A(.513), .04), (A(.744), .19), (LAUNCH_FRAME, -.80)])\n+        heading = interp(f, [(1, -.08), (A(.308), -.18), (A(.795), -.50), (LAUNCH_FRAME, -.32)])\n         return Vector((p.x, p.y, z)), (0.0, pitch, heading)\n     if f <= FLIGHT_END_FRAME:                                 # ballistic breach, rolling onto its side\n         q = (f - LAUNCH_FRAME) / FPS\n         p = ORCA_LAUNCH_POINT + FLIGHT_VELOCITY * q\n         p.z -= .5 * GRAVITY * q * q\n-        pitch = interp(f, [(LAUNCH_FRAME, -.80), (61, -.05), (73, .20), (FLIGHT_END_FRAME, .48)])\n-        roll = interp(f, [(LAUNCH_FRAME, 0), (61, .18), (77, .9), (FLIGHT_END_FRAME, 1.1)])\n+        pitch = interp(f, [(LAUNCH_FRAME, -.80), (flight_frame(.4375), -.05), (flight_frame(.6875), .20), (FLIGHT_END_FRAME, .48)])\n+        roll = interp(f, [(LAUNCH_FRAME, 0), (flight_frame(.4375), .18), (flight_frame(.771), .9), (FLIGHT_END_FRAME, 1.1)])\n         return p, (roll, pitch, -.32)\n     q = (f - FLIGHT_END_FRAME) / FPS                          # under water: glides off, rights itself\n     end = ORCA_LAUNCH_POINT + FLIGHT_VELOCITY * ((FLIGHT_END_FRAME - LAUNCH_FRAME) / FPS)\n-    z = interp(f, [(FLIGHT_END_FRAME, -2.12), (101, -4.0), (135, -2.9), (CLIP_FRAMES, -2.8)])\n-    return Vector((end.x + .42 * q, end.y + .6 * q, z)), (interp(f, [(FLIGHT_END_FRAME, 1.1), (114, 0)]), .12, .25)\n+    z = interp(f, [(FLIGHT_END_FRAME, UNDER_DEPTH), (FLIGHT_END_FRAME + 13, -4.0), (135, -2.9), (CLIP_FRAMES, -2.8)])\n+    return Vector((end.x + .42 * q, end.y + .6 * q, z)), (interp(f, [(FLIGHT_END_FRAME, 1.1), (FLIGHT_END_FRAME + 26, 0)]), .12, .25)\n \n \n def orca_swim_effort(f):\n-    return interp(f, [(1, 3), (24, 7), (LAUNCH_FRAME, 9), (73, 3), (94, 1.8), (CLIP_FRAMES, .5)])\n+    return interp(f, [(1, 3), (approach_frame(.59), 7), (LAUNCH_FRAME, 9), (73, 3), (94, 1.8), (CLIP_FRAMES, .5)])\n \n \n # =============================== kayaker behaviour ===============================\n@@ -347,7 +398,7 @@\n \n \n def watch_orca_weight(f):\n-    return smooth((f - 45) / 13)\n+    return smooth((f - (LAUNCH_FRAME + 5)) / 13)\n \n \n def key(o, f):\n@@ -375,6 +426,53 @@\n     return loc, rot\n \n \n+# =============================== follow camera ===============================\n+class CriticallyDampedSpring:\n+    \"\"\"Smoothly chases a moving target (no overshoot), the classic camera-operator lag.\"\"\"\n+    def __init__(self, hz, value=0.0):\n+        self.w, self.x, self.v = 2 * math.pi * hz, value, 0.0\n+\n+    def step(self, target, dt=1 / FPS):\n+        a = self.w * self.w * (target - self.x) - 2 * self.w * self.v\n+        self.v += a * dt\n+        self.x += self.v * dt\n+        return self.x\n+\n+\n+tilt_spring, zoom_spring, pan_spring = (CriticallyDampedSpring(CAMERA_SPRING_HZ) for _ in range(3))\n+BASE_LENS = camd.lens\n+\n+\n+def jump_follow_target(f):\n+    \"\"\"0..1: how high the orca is (looking a few frames ahead), scaled by the jump-height slider.\"\"\"\n+    ahead, _ = orca_pose(f + JUMP_FOLLOW_LEAD_FRAMES)\n+    return JUMP_FOLLOW_STRENGTH * max(0.0, min(1.0, ahead.z / JUMP_HEIGHT))\n+\n+\n+def getaway_pan_target(kayak_pos, getaway_start_pos):\n+    \"\"\"Pan angle (rad, + = right) that keeps a share of the kayak's getaway in frame.\"\"\"\n+    if getaway_start_pos is None:\n+        return 0.0\n+    bearing_now = math.atan2(kayak_pos.x - cam.location.x, kayak_pos.y - cam.location.y)\n+    bearing_start = math.atan2(getaway_start_pos.x - cam.location.x, getaway_start_pos.y - cam.location.y)\n+    return GETAWAY_FOLLOW_STRENGTH * GETAWAY_PAN_FOLLOW * (bearing_now - bearing_start)\n+\n+\n+def move_camera(f, kayak_pos, getaway_start_pos):\n+    up = jump_follow_target(f)\n+    tilt = tilt_spring.step(JUMP_FOLLOW_TILT_MAX * up)\n+    zoom = zoom_spring.step(JUMP_FOLLOW_ZOOM_MAX * up)\n+    pan = pan_spring.step(getaway_pan_target(kayak_pos, getaway_start_pos))\n+    cam.rotation_euler = (math.pi / 2 + CAMERA_PITCH + tilt, 0, -pan)\n+    camd.lens = BASE_LENS * (1 + zoom)\n+    cam.keyframe_insert(data_path='rotation_euler', frame=f)\n+    camd.keyframe_insert(data_path='lens', frame=f)\n+    return tilt, zoom, pan\n+\n+\n+camera_log = {}\n+getaway_start_pos = None\n+\n # =============================== animate ===============================\n travel, stroke, tail_phase = 0.0, 0.0, 0.0\n blade_log = []\n@@ -385,12 +483,12 @@\n     orca.location = loc\n     orca.rotation_euler = (roll, pitch, heading)\n     tail_phase += 2 * math.pi * max(.3, .26 * orca_swim_effort(f) / 1.4) / FPS\n-    amp = interp(f, [(1, .14), (25, .26), (LAUNCH_FRAME, .30), (50, .1), (76, .15), (94, .25), (CLIP_FRAMES, .12)])\n+    amp = interp(f, [(1, .14), (approach_frame(.615), .26), (LAUNCH_FRAME, .30), (LAUNCH_FRAME + 10, .1), (76, .15), (94, .25), (CLIP_FRAMES, .12)])\n     tail.rotation_euler.y = -.10 + amp * math.sin(tail_phase - 1.8)\n     fluke.rotation_euler.y = amp * 1.55 * math.sin(tail_phase - 2.9)\n     for s, fin in zip((-1, 1), pectorals):\n         fin.rotation_euler.x = s * (.10 * math.sin(tail_phase - .6) +\n-                                    interp(f, [(1, 0), (42, -.28), (61, -.40), (83, .25), (107, 0)]))\n+                                    interp(f, [(1, 0), (LAUNCH_FRAME + 2, -.28), (flight_frame(.4375), -.40), (83, .25), (107, 0)]))\n     # ---- kayak ----\n     if f > 1:\n         travel += boat_speed(f) / FPS\n@@ -420,6 +518,9 @@\n     else:\n         head.rotation_euler = (0, 0, .08 * math.sin(t))\n     pose_arms()\n+    if getaway_start_pos is None and f >= GETAWAY_FRAME:\n+        getaway_start_pos = kayak.location.copy()\n+    camera_log[f] = move_camera(f, kayak.location, getaway_start_pos)\n     bpy.context.view_layer.update()\n     blade = min((paddle.matrix_world @ Vector((s * 1.15, 0, 0)) for s in (-1, 1)), key=lambda v: v.z)\n     if brace < .05:                       # stroking (not bracing)\n@@ -442,7 +543,7 @@\n \n # =============================== checks ===============================\n orca_parts = [body, tailstock, fluke_mesh, dorsal]\n-for f in (1, LAUNCH_FRAME, 62, SPLASH_FRAME, FLIGHT_END_FRAME, 120, CLIP_FRAMES):\n+for f in (1, round(LAUNCH_FRAME), round(APEX_FRAME), SPLASH_FRAME, round(FLIGHT_END_FRAME), 120, CLIP_FRAMES):\n     sc.frame_set(f)\n     bpy.context.view_layer.update()\n     zs = [(o.matrix_world @ v.co).z for o in orca_parts for v in o.data.vertices]\n@@ -455,4 +556,9 @@\n fwd = sum(1 for (f0, x0), (f1, x1) in zip(wet, wet[1:]) if f1 == f0 + 1 and x1 > x0)\n print('low-blade frames sweeping back %d / forward %d (blade z %.2f..%.2f)' % (back, fwd, min(b[2] for b in blade_log), max(b[2] for b in blade_log)))\n print('kayak travel %.2f m' % travel)\n+print('sliders JUMP_HEIGHT=%.2f GETAWAY_SPEED=%.2f (strengths %.2f / %.2f): launch f%.1f, apex frame %d, splash f%d' %\n+      (JUMP_HEIGHT, GETAWAY_SPEED, JUMP_FOLLOW_STRENGTH, GETAWAY_FOLLOW_STRENGTH, LAUNCH_FRAME, round(APEX_FRAME), SPLASH_FRAME))\n+print('max camera tilt %.1f deg, zoom +%.1f%%, final pan %.1f deg' % (\n+    math.degrees(max(c[0] for c in camera_log.values())), 100 * max(c[1] for c in camera_log.values()),\n+    math.degrees(camera_log[CLIP_FRAMES][2])))\n sc.frame_set(1)"
    },
    "params": [
     {
      "key": "jump_height",
      "label": "Orca jump height",
      "suffix": " m",
      "values": [
       2.5,
       3.6,
       5.0,
       6.5
      ],
      "default_index": 1,
      "env": "JUMP_HEIGHT",
      "note": "orca centre height above the water at the apex; v1/v2 (the original run) reach 3.63"
     },
     {
      "key": "getaway_speed",
      "label": "Kayak getaway speed",
      "suffix": "×",
      "values": [
       0.6,
       1.0,
       1.6,
       2.4
      ],
      "default_index": 1,
      "env": "GETAWAY_SPEED",
      "note": "multiple of the v2 getaway sprint speed (1.25 m/s)"
     }
    ],
    "grid": [
     {
      "jump_height": 2.5,
      "getaway_speed": 0.6,
      "i": 0,
      "j": 0,
      "motion_ref": "media/teaser_g00_mref.mp4",
      "video": "media/teaser_g00_video.mp4"
     },
     {
      "jump_height": 2.5,
      "getaway_speed": 1.0,
      "i": 0,
      "j": 1,
      "motion_ref": "media/teaser_g01_mref.mp4",
      "video": "media/teaser_g01_video.mp4"
     },
     {
      "jump_height": 2.5,
      "getaway_speed": 1.6,
      "i": 0,
      "j": 2,
      "motion_ref": "media/teaser_g02_mref.mp4",
      "video": "media/teaser_g02_video.mp4"
     },
     {
      "jump_height": 2.5,
      "getaway_speed": 2.4,
      "i": 0,
      "j": 3,
      "motion_ref": "media/teaser_g03_mref.mp4",
      "video": "media/teaser_g03_video.mp4"
     },
     {
      "jump_height": 3.6,
      "getaway_speed": 0.6,
      "i": 1,
      "j": 0,
      "motion_ref": "media/teaser_g10_mref.mp4",
      "video": "media/teaser_g10_video.mp4"
     },
     {
      "jump_height": 3.6,
      "getaway_speed": 1.0,
      "i": 1,
      "j": 1,
      "motion_ref": "media/teaser_g11_mref.mp4",
      "video": "media/teaser_g11_video.mp4"
     },
     {
      "jump_height": 3.6,
      "getaway_speed": 1.6,
      "i": 1,
      "j": 2,
      "motion_ref": "media/teaser_g12_mref.mp4",
      "video": "media/teaser_g12_video.mp4"
     },
     {
      "jump_height": 3.6,
      "getaway_speed": 2.4,
      "i": 1,
      "j": 3,
      "motion_ref": "media/teaser_g13_mref.mp4",
      "video": "media/teaser_g13_video.mp4"
     },
     {
      "jump_height": 5.0,
      "getaway_speed": 0.6,
      "i": 2,
      "j": 0,
      "motion_ref": "media/teaser_g20_mref.mp4",
      "video": "media/teaser_g20_video.mp4"
     },
     {
      "jump_height": 5.0,
      "getaway_speed": 1.0,
      "i": 2,
      "j": 1,
      "motion_ref": "media/teaser_g21_mref.mp4",
      "video": "media/teaser_g21_video.mp4"
     },
     {
      "jump_height": 5.0,
      "getaway_speed": 1.6,
      "i": 2,
      "j": 2,
      "motion_ref": "media/teaser_g22_mref.mp4",
      "video": "media/teaser_g22_video.mp4"
     },
     {
      "jump_height": 5.0,
      "getaway_speed": 2.4,
      "i": 2,
      "j": 3,
      "motion_ref": "media/teaser_g23_mref.mp4",
      "video": "media/teaser_g23_video.mp4"
     },
     {
      "jump_height": 6.5,
      "getaway_speed": 0.6,
      "i": 3,
      "j": 0,
      "motion_ref": "media/teaser_g30_mref.mp4",
      "video": "media/teaser_g30_video.mp4"
     },
     {
      "jump_height": 6.5,
      "getaway_speed": 1.0,
      "i": 3,
      "j": 1,
      "motion_ref": "media/teaser_g31_mref.mp4",
      "video": "media/teaser_g31_video.mp4"
     },
     {
      "jump_height": 6.5,
      "getaway_speed": 1.6,
      "i": 3,
      "j": 2,
      "motion_ref": "media/teaser_g32_mref.mp4",
      "video": "media/teaser_g32_video.mp4"
     },
     {
      "jump_height": 6.5,
      "getaway_speed": 2.4,
      "i": 3,
      "j": 3,
      "motion_ref": "media/teaser_g33_mref.mp4",
      "video": "media/teaser_g33_video.mp4"
     }
    ]
   }
  ]
 },
 "method": {
  "scene": "media/method_scene.jpg",
  "actor": "media/method_actor.jpg",
  "first_frame": "media/method_firstframe2.jpg",
  "prompt": "The raccoon turns around on the carpet in the near foreground, trots a few steps to the right and loops back toward the small yellow round table, springs straight up from the floor onto the tabletop, spins after its ringed tail twice on the table, then curls up in a tight ball on the tabletop with its tail wrapped over its nose.",
  "depth": "media/method_depth.jpg",
  "segment": "media/method_segment.jpg",
  "cards": [
   {
    "id": "quadruped.jump_onto.coros2011",
    "skill": "jump onto",
    "body_plan": "quadruped",
    "clip": "media/card_jump_onto.mp4"
   },
   {
    "id": "quadruped.bound.coros2011",
    "skill": "bound",
    "body_plan": "quadruped",
    "clip": "media/card_bound.mp4"
   }
  ],
  "placeholder": false,
  "program": [
   "actor = add_actor(\"raccoon\", rig=quadruped)",
   "table, bed = scene.round_tabletop, scene.turquoise_mattress",
   "",
   "actor.raccoon_walk_to(table.edge(approach_deg=165))",
   "actor.raccoon_jump_onto(table)",
   "actor.raccoon_spin(turns=2)",
   "actor.raccoon_curl_up()"
  ],
  "skills": [
   "def raccoon_walk_to(self, spot, speed=0.7, R=0.15): ...",
   "def raccoon_jump_onto(self, surface): ...",
   "def raccoon_spin(self, turns=2, frames=None): ...",
   "def raccoon_curl_up(self, frames=24): ..."
  ],
  "motion_ref": "media/method_mref2.mp4",
  "video": "media/method_video2.mp4",
  "edit_instruction": "Instead of curling up on the table, jump over onto the bed and curl up there.",
  "edit_program": [
   "actor = add_actor(\"raccoon\", rig=quadruped)",
   "table, bed = scene.round_tabletop, scene.turquoise_mattress",
   "",
   "actor.raccoon_walk_to(table.edge(approach_deg=165))",
   "actor.raccoon_jump_onto(table)",
   "actor.raccoon_spin(turns=2)",
   "actor.raccoon_jump_onto(bed)",
   "actor.raccoon_curl_up()"
  ],
  "edit_motion_ref": "media/method_e1_mref2.mp4",
  "edit_video": "media/method_e1_video2.mp4",
  "turntable": "media/method_turntable.mp4"
 },
 "retrieval": [
  {
   "id": "mit_closet_img00297__corgi",
   "label": "Corgi",
   "scene": "media/ret_mit_closet_img00297__corgi_scene.jpg",
   "actor": "media/ret_mit_closet_img00297__corgi_actor.jpg",
   "first_frame": "media/ret_mit_closet_img00297__corgi_firstframe.jpg",
   "prompt": "The corgi starts on the floor in front of the small wooden step stool, hops up onto its top, jumps down and scampers behind the cherry-wood drawer island until it disappears, pokes its head out past the island's right end, then bounds back out toward the front and flops over onto its back.",
   "cards": [
    {
     "id": "quadruped.jump_onto.coros2011",
     "skill": "jump onto",
     "body_plan": "quadruped",
     "clip": "media/card_jump_onto.mp4"
    },
    {
     "id": "quadruped.jump_off.coros2011",
     "skill": "jump off",
     "body_plan": "quadruped",
     "clip": "media/card_jump_off.mp4"
    },
    {
     "id": "quadruped.walk.coros2011",
     "skill": "walk",
     "body_plan": "quadruped",
     "clip": "media/card_walk.mp4"
    },
    {
     "id": "quadruped.trot.coros2011",
     "skill": "trot",
     "body_plan": "quadruped",
     "clip": "media/card_trot.mp4"
    },
    {
     "id": "quadruped.bound.coros2011",
     "skill": "bound",
     "body_plan": "quadruped",
     "clip": "media/card_bound.mp4"
    }
   ],
   "with": {
    "motion_ref": "media/ret_mit_closet_img00297__corgi_with_mref.mp4",
    "video": "media/ret_mit_closet_img00297__corgi_with_video.mp4"
   },
   "without": {
    "motion_ref": "media/ret_mit_closet_img00297__corgi_without_mref.mp4",
    "video": "media/ret_mit_closet_img00297__corgi_without_video.mp4"
   }
  }
 ],
 "baselines": [
  {
   "id": "mit_museum_img00937__life_size_wooden_artist_s_mannequin",
   "label": "Wooden mannequin",
   "scene": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_scene.jpg",
   "actor": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_actor.jpg",
   "first_frame": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_firstframe.jpg",
   "prompt": "Standing on the grey floor just right of the long wooden bench in the foreground, the life-size wooden artist's mannequin steps up onto the bench's empty right end in one high stride, then flings both arms straight overhead and folds forward into a deep, slow bow until its fingertips touch its toes.",
   "thumb": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_thumb.jpg",
   "generation": {
    "ours": {
     "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_g_ours.mp4",
     "controls": [
      {
       "label": "Motion render (input to the video model)",
       "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_g_ours_ctrl.mp4",
       "blend": "normal"
      }
     ]
    },
    "e2e": {
     "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_g_e2e2.mp4",
     "controls": []
    },
    "lcv": {
     "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_g_lcv.mp4",
     "controls": [
      {
       "label": "DNOCS box render (input to the video model)",
       "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_g_lcv_dnocs.mp4",
       "blend": "screen"
      },
      {
       "label": "Boxes drawn on the scene photo",
       "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_g_lcv_ctrl.mp4",
       "blend": "normal"
      }
     ]
    },
    "neural": {
     "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_g_neural.mp4",
     "controls": [
      {
       "label": "Motion render (input to the video model)",
       "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_g_neural_ctrl.mp4",
       "blend": "normal"
      }
     ]
    }
   },
   "edits": [
    {
     "label": "Edit 1",
     "instruction": "Stop the bow when the torso is level with the floor, instead of folding down to the toes.",
     "methods": {
      "ours": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e1_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e1_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e1_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e1_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e1_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e1_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e1_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e1_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    },
    {
     "label": "Edit 2",
     "instruction": "Bow 3 times, straightening up between bows.",
     "methods": {
      "ours": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e2_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e2_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e2_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e2_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e2_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e2_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e2_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e2_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    },
    {
     "label": "Edit 3",
     "instruction": "Make every move a separate jointed step, freezing for a moment between moves.",
     "methods": {
      "ours": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e3_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e3_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e3_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e3_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e3_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e3_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e3_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_museum_img00937__life_size_wooden_artist_s_mannequin_e3_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    }
   ]
  },
  {
   "id": "mit_garage_img00531__rc_dump_truck",
   "label": "RC dump truck",
   "scene": "media/bl_mit_garage_img00531__rc_dump_truck_scene.jpg",
   "actor": "media/bl_mit_garage_img00531__rc_dump_truck_actor.jpg",
   "first_frame": "media/bl_mit_garage_img00531__rc_dump_truck_firstframe.jpg",
   "prompt": "Headlights blinking, the yellow RC dump truck pulls away from the concrete floor in the near foreground, rumbles left to the black engine hoist and noses between its two splayed legs, backs straight out, swings round in a tight three-point turn, reverses up against the black sawhorse holding the red wheelbarrow, and tips its bed all the way up before slamming it down.",
   "thumb": "media/bl_mit_garage_img00531__rc_dump_truck_thumb.jpg",
   "generation": {
    "ours": {
     "video": "media/bl_mit_garage_img00531__rc_dump_truck_g_ours.mp4",
     "controls": [
      {
       "label": "Motion render (input to the video model)",
       "src": "media/bl_mit_garage_img00531__rc_dump_truck_g_ours_ctrl.mp4",
       "blend": "normal"
      }
     ]
    },
    "e2e": {
     "video": "media/bl_mit_garage_img00531__rc_dump_truck_g_e2e2.mp4",
     "controls": []
    },
    "lcv": {
     "video": "media/bl_mit_garage_img00531__rc_dump_truck_g_lcv.mp4",
     "controls": [
      {
       "label": "DNOCS box render (input to the video model)",
       "src": "media/bl_mit_garage_img00531__rc_dump_truck_g_lcv_dnocs.mp4",
       "blend": "screen"
      },
      {
       "label": "Boxes drawn on the scene photo",
       "src": "media/bl_mit_garage_img00531__rc_dump_truck_g_lcv_ctrl.mp4",
       "blend": "normal"
      }
     ]
    },
    "neural": {
     "video": "media/bl_mit_garage_img00531__rc_dump_truck_g_neural.mp4",
     "controls": [
      {
       "label": "Motion render (input to the video model)",
       "src": "media/bl_mit_garage_img00531__rc_dump_truck_g_neural_ctrl.mp4",
       "blend": "normal"
      }
     ]
    }
   },
   "edits": [
    {
     "label": "Edit 1",
     "instruction": "Tip the bed only halfway up (about 25°).",
     "methods": {
      "ours": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e1_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e1_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e1_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e1_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e1_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e1_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e1_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e1_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    },
    {
     "label": "Edit 2",
     "instruction": "Reverse up against the black garbage bag by the brown column instead of the sawhorse.",
     "methods": {
      "ours": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e2_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e2_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e2_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e2_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e2_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e2_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e2_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e2_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    },
    {
     "label": "Edit 3",
     "instruction": "Tip the bed 3 times instead of once.",
     "methods": {
      "ours": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e3_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e3_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e3_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e3_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e3_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e3_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_garage_img00531__rc_dump_truck_e3_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_garage_img00531__rc_dump_truck_e3_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    }
   ]
  },
  {
   "id": "mit_children_room_img00214__small_humanoid_toy_robot",
   "label": "Humanoid toy robot",
   "scene": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_scene.jpg",
   "actor": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_actor.jpg",
   "first_frame": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_firstframe.jpg",
   "prompt": "The small humanoid toy robot stands on the floor beside the white play table's visible near-right leg and pumps both arms overhead three times. The camera pans gently toward the table entry as the robot crouches and walks beneath an opaque section of the tabletop and front apron, then holds while its head and torso are hidden for two seconds, with feet allowed to remain visible. The camera pans back toward the leg as the robot reverses out and stands upright. It drops into a deep squat and performs a forward roll on the clear foreground floor while the camera follows with a small, smooth pan.",
   "thumb": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_thumb.jpg",
   "generation": {
    "ours": {
     "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_g_ours.mp4",
     "controls": [
      {
       "label": "Motion render (input to the video model)",
       "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_g_ours_ctrl.mp4",
       "blend": "normal"
      }
     ]
    },
    "e2e": {
     "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_g_e2e2.mp4",
     "controls": []
    },
    "lcv": {
     "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_g_lcv.mp4",
     "controls": [
      {
       "label": "DNOCS box render (input to the video model)",
       "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_g_lcv_dnocs.mp4",
       "blend": "screen"
      },
      {
       "label": "Boxes drawn on the scene photo",
       "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_g_lcv_ctrl.mp4",
       "blend": "normal"
      }
     ]
    },
    "neural": {
     "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_g_neural.mp4",
     "controls": [
      {
       "label": "Motion render (input to the video model)",
       "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_g_neural_ctrl.mp4",
       "blend": "normal"
      }
     ]
    }
   },
   "edits": [
    {
     "label": "Edit 1",
     "instruction": "Do the forward roll 3 times in a row instead of once.",
     "methods": {
      "ours": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e1_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e1_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e1_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e1_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e1_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e1_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e1_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e1_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    },
    {
     "label": "Edit 2",
     "instruction": "Run the whole clip at 1.25× speed.",
     "methods": {
      "ours": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e2_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e2_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e2_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e2_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e2_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e2_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e2_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e2_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    },
    {
     "label": "Edit 3",
     "instruction": "After the last roll, stand up, turn to face the white play table and point one arm at it.",
     "methods": {
      "ours": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e3_ours.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e3_ours_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "e2e": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e3_e2e2.mp4",
       "controls": []
      },
      "lcv": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e3_lcv.mp4",
       "controls": [
        {
         "label": "DNOCS box render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e3_lcv_dnocs.mp4",
         "blend": "screen"
        },
        {
         "label": "Boxes drawn on the scene photo",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e3_lcv_ctrl.mp4",
         "blend": "normal"
        }
       ]
      },
      "neural": {
       "video": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e3_neural.mp4",
       "controls": [
        {
         "label": "Motion render (input to the video model)",
         "src": "media/bl_mit_children_room_img00214__small_humanoid_toy_robot_e3_neural_ctrl.mp4",
         "blend": "normal"
        }
       ]
      }
     }
    }
   ]
  }
 ],
 "interaction": {
  "label": "Robot arm, gecko and blocks",
  "scene": "media/ix_scene.jpg",
  "actor": "media/ix_actor.jpg",
  "first_frame": "media/ix_firstframe.jpg",
  "prompt": "A small robot arm picks up a red block and sets it down, then stacks a blue block on top of it and a yellow block on top of that. A gecko scurries out from behind the right plant pot and climbs the tower; the yellow block topples off and tumbles across the table, the arm turns its gripper toward the gecko, and the gecko flees back behind the pot.",
  "steps": [
   {
    "label": "Generated video",
    "instruction": "",
    "program": {
     "kind": "full",
     "code": "# Preserve the entire accepted scene and base animation, then correct collisions only.\n# Unchanged accepted scene, geometry, camera and base choreography.\nimport bpy, math, numpy as np\nfrom mathutils import Vector, Matrix\nimport b3_tools as T\nK=T.K(); W,H=T.W,T.H\nn=Vector((.00581129,.98890482,.14843679)); n.normalize(); Z=-n; X=Vector((1,0,0)); X=(X-X.dot(Z)*Z).normalized(); Y=Z.cross(X).normalized()\nR=Matrix((X,Y,Z)); C=Vector((0,0,.3372831))\ndef cvworld(p): return R@Vector(p)+C\ndef ray(u,v): return R@Vector(((u-K[0,2])/K[0,0],(v-K[1,2])/K[1,1],1))\ndef onplane(u,v,z=0):\n r=ray(u,v); return C+r*((z-C.z)/r.z)\ndef atdepth(u,v,dep):return cvworld(((u-K[0,2])/K[0,0]*dep,(v-K[1,2])/K[1,1]*dep,dep))\ncamd=bpy.data.cameras.new('Camera'); cam=bpy.data.objects.new('Camera',camd);bpy.context.collection.objects.link(cam)\ncam.location=C; cam.rotation_euler=(R@Matrix(((1,0,0),(0,-1,0),(0,0,-1)))).to_euler();camd.type='PERSP';camd.sensor_width=36;camd.lens=K[0,0]*36/W\ncamd.shift_x=-(K[0,2]-W/2)/W;camd.shift_y=(K[1,2]-H/2)/W\nbpy.context.scene.camera=cam\nbpy.context.scene.render.pixel_aspect_x=1; bpy.context.scene.render.pixel_aspect_y=K[0,0]/K[1,1]\n# primitives\n\ndef empty(name,parent=None,loc=(0,0,0)):\n o=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(o);o.parent=parent;o.location=loc;return o\n\ndef cube(name,loc,size,parent=None,bevel=0):\n bpy.ops.mesh.primitive_cube_add(size=1);o=bpy.context.object;o.name=name;o.parent=parent;o.location=loc;o.dimensions=size;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)\n if bevel: m=o.modifiers.new('soft edges','BEVEL');m.width=bevel;m.segments=2;o.modifiers.new('normals','WEIGHTED_NORMAL')\n return o\n\ndef uv(name,loc,scale,parent=None):\n bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8);o=bpy.context.object;o.name=name;o.parent=parent;o.location=loc;o.scale=scale\n for p in o.data.polygons:p.use_smooth=True\n return o\n\ndef cyl(name,loc,radius,depth,parent=None,r2=None):\n bpy.ops.mesh.primitive_cone_add(vertices=32,radius1=radius,radius2=radius if r2 is None else r2,depth=depth);o=bpy.context.object;o.name=name;o.parent=parent;o.location=loc\n o.modifiers.new('edge normals','WEIGHTED_NORMAL');return o\n\nfloor=cube('SCN_table',(0,1,-.026),(2.5,2.4,.052))\nwall=cube('SCN_back_wall',(0,1.9,.65),(3,.03,1.35))\n# back wall/table line should be at photo v434\nback=onplane(512,434);wall.location.y=back.y\npots=[]\nfor name,u,v,rad,h in [('left',340,561,.065,.143),('right',586,561,.079,.167)]:\n p=onplane(u,v);pots.append(p);cyl('SCN_'+name+'_pot',p+Vector((0,0,h/2)),rad,h,r2=rad*1.08)\nprint('Camera',tuple(C),'rotation',tuple(cam.rotation_euler),'lens',camd.lens)\nprint('pots',pots,'wall',wall.location.y)\nfor u,v in [(180,600),(328,644),(396,615),(483,630),(760,551)]:print('plane point',u,v,tuple(onplane(u,v)))\n\n# Refine pot geometry by matching projected silhouette extrema\nfor nm,vals in [('left',(-.17447583,.88872577,.06919952,.12535177)),('right',(.07445397,.89976773,.08610115,.14426307))]:\n o=bpy.data.objects['SCN_'+nm+'_pot'];bpy.data.objects.remove(o,do_unlink=True)\n x,y,r,h=vals;cyl('SCN_'+nm+'_pot',(x,y,h/2),r,h,r2=r*1.08)\n# Vegetation: depth-lifted coarse relief foliage, backed by a closed silhouette\nimport cv2\n\ndef foliage(name,box,points,dep):\n mask=T.segment(box=box,points=points,point_labels=[1]*len(points)); mask=np.asarray(mask,dtype=np.uint8)\n contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)\n verts=[];faces=[]\n for con in contours:\n  if cv2.contourArea(con)<100:continue\n  poly=cv2.approxPolyDP(con,2.8,True)[:,0,:];N=len(poly);start=len(verts)\n  for d in (dep,dep+.022):\n   for u,v in poly:verts.append(tuple(atdepth(float(u),float(v),d)))\n  faces.append(tuple(start+i for i in range(N-1,-1,-1)));faces.append(tuple(start+N+i for i in range(N)))\n  for i in range(N):j=(i+1)%N;faces.append((start+i,start+j,start+N+j,start+N+i))\n # raised leaf facets add volumes rather than a featureless silhouette\n rng=np.random.default_rng(9 if 'right' in name else 12)\n for i in range(90 if 'right' in name else 60):\n  for trial in range(100):\n   u=rng.integers(box[0],box[2]);v=rng.integers(box[1],box[3]);\n   if mask[v,u]:break\n  if not mask[v,u]:continue\n  ang=rng.uniform(0,math.pi);length=rng.uniform(18,38) if 'right' in name else rng.uniform(22,44);wid=length*(.37 if 'right' in name else .10)\n  du,dv=math.cos(ang),math.sin(ang)\n  pts=[(u-du*length,v-dv*length),(u-dv*wid,v+du*wid),(u+du*length,v+dv*length),(u+dv*wid,v-du*wid),(u,v)]\n  if not all(0<=int(a)<W and 0<=int(b)<H and mask[int(b),int(a)] for a,b in pts):continue\n  st=len(verts)\n  for j,(a,b) in enumerate(pts):verts.append(tuple(atdepth(a,b,dep-(.013 if j<4 else .036))))\n  for j in range(4):faces.append((st+j,st+(j+1)%4,st+4))\n mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update();o=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(o);return o\nfoliage('SCN_right_foliage',[267,43,913,431],[[600,207],[552,300]],.93)\nfoliage('SCN_left_foliage',[182,226,445,421],[[295,328]],.97)\n# Cube centres: bottom front silhouette must lie on the table, not the centre\nblocks=[]\nfor nm,u,v in [('red',328,630),('blue',396,606),('yellow',483,620)]:\n p=onplane(u,v);p.z=.025;o=cube('ACT_prop_'+nm+'_block',p,(.05,.05,.05),bevel=.0015);o.rotation_euler.z=-.20;blocks.append(o)\n# fixed robot pedestal and six-axis articulation\nbasepos=onplane(179,585);basepos.y+=.015\nrob=empty('ACT_robot_arm_root',loc=basepos)\nplate=cube('ACT_robot_arm_mount',(0,0,.006),(.153,.10,.012),rob,.006)\nbase=cyl('ACT_robot_arm_base',(0,0,.048),.051,.075,rob)\nyaw=empty('ACT_robot_arm_base_yaw',rob,(0,0,.086))\n# link meshes originate at joints and extend +Z; integral rounded joint shells\n\ndef join_objs(obs,name,parent=None):\n bpy.ops.object.select_all(action='DESELECT')\n for o in obs:o.select_set(True)\n bpy.context.view_layer.objects.active=obs[0];bpy.ops.object.join();o=obs[0];o.name=name\n if parent:o.parent=parent\n return o\n\ndef beam(name,L,width,depth,parent):\n b=cube(name,(0,0,L*.5),(width,depth,L),None,.009)\n # origin at bottom joint\n bpy.context.scene.cursor.location=(0,0,0);bpy.context.view_layer.objects.active=b;bpy.ops.object.origin_set(type='ORIGIN_CURSOR');b.parent=parent;b.location=(0,0,0)\n return b\nL1=.133;L2=.121\nupper=beam('ACT_robot_arm_shoulder',L1,.049,.048,yaw)\nelbow=beam('ACT_robot_arm_elbow',L2,.043,.040,upper);elbow.location.z=L1\nwp=cyl('ACT_robot_arm_wrist_pitch',(0,0,L2),.022,.038,elbow)\npalm=cube('ACT_robot_arm_wrist_roll',(0,0,.030),(.052,.037,.020),wp,.004)\nfingers=[]\nfor s in [-1,1]:\n a=cube('finger',(s*.031,0,.025),(.012,.018,.047),None,.003)\n b=cube('tip',(s*.024,0,.046),(.022,.018,.012),None,.002)\n o=join_objs([a,b],'ACT_robot_arm_finger_'+str(s));bpy.context.scene.cursor.location=(s*.028,0,0);bpy.context.view_layer.objects.active=o;bpy.ops.object.origin_set(type='ORIGIN_CURSOR');o.parent=palm;o.location=(s*.028,0,.009);fingers.append(o)\n# initial joint solution using pixel target silhouette\nS=basepos+Vector((0,0,.086))\n# upper joint raised via shoulder axis: should reach the upper-left elbow in the photo\nprint('Robot shoulder',tuple(S),'screen samples',tuple(atdepth(210,299,.79)),tuple(atdepth(326,382,.79)))\nprint('blocks',[(o.name,tuple(o.location)) for o in blocks])\n\n# Raise shoulder hinge above pedestal; links are actual parented joints\nL1=.145\nupper.scale.z=L1/.133;elbow.location.z=.133 # compensated parent's scale removed below\n# apply link scale only to mesh, keep transform uniform\nupper.data.transform(Matrix.Diagonal((1,1,L1/.133,1)));upper.scale.z=1;elbow.location.z=L1\nyaw.location.z=.130\n# joint shells joined into each link at local origin\nfor o,r in [(upper,.028),(elbow,.025)]:\n oldparent=o.parent;oldloc=o.location.copy();o.parent=None;o.location=(0,0,0)\n hub=uv('joint_shell',(0,0,0),(r,r,r));o=join_objs([o,hub],o.name);o.parent=oldparent;o.location=oldloc\n# pedestal neck integral into static base\nneck=cube('neck',(basepos.x,basepos.y,.105),(.052,.049,.051),None,.01)\n# Keep neck under actor root preserving world geometry\nneck.parent=rob;neck.location=(0,0,.105);neck.name='ACT_robot_arm_neck'\n\ndef pose_arm(target,down=math.pi,spread=.030):\n s=basepos+Vector((0,0,.130));d=Vector(target)-s;r=math.hypot(d.x,d.y);dist=min(math.hypot(r,d.z),L1+L2-.0001)\n a=math.atan2(d.z,r)+math.acos(max(-1,min(1,(dist*dist+L1*L1-L2*L2)/(2*L1*dist))))\n b=math.atan2(d.z-L1*math.sin(a),r-L1*math.cos(a))\n yaw.rotation_euler.z=math.atan2(d.y,d.x);upper.rotation_euler.y=math.pi/2-a;elbow.rotation_euler.y=a-b\n wp.rotation_euler.y=down-(math.pi/2-b)\n for o,sn in zip(fingers,[-1,1]):o.location.x=sn*spread\ninitial_wrist=atdepth(327,389,.79)\npose_arm(initial_wrist,2.28,.034)\n# Gecko: +X is its nose, sprawling legs below a low elongated body\ngecko=empty('ACT_gecko_root')\nbody=uv('ACT_gecko_body',(0,0,0),(.058,.025,.021),gecko)\nhead=uv('ACT_gecko_head',(.061,0,.018),(.033,.029,.025),body)\ntail=uv('ACT_gecko_tail_base',(-.071,0,-.003),(.041,.014,.013),body)\ntailtip=uv('ACT_gecko_tail_tip',(-1.10,0,0),(.9,.62,.65),tail) # inherits scaled primitive; replace hierarchy scaling below\n# use applied scale on all organic parts so their child frames are metric\nfor o in [body,head,tail]:\n bpy.context.view_layer.objects.active=o;bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)\ntailtip.location=(-.042,0,0);tailtip.scale=(.031,.007,.007)\n# paired eyes one mesh\nes=[]\nfor side in [-1,1]:es.append(uv('eye',(.077,side*.023,.030),(.010,.009,.010)))\neyes=join_objs(es,'ACT_gecko_eyes');eyes.parent=body\n# 4 independently articulated splayed legs, two segments each, toes part of foot segment\nlegs=[]\nfor front,side,label in [(False,1,'LH'),(True,1,'LF'),(False,-1,'RH'),(True,-1,'RF')]:\n x=.035 if front else -.036\n a=uv('ACT_gecko_'+label+'_upper',(x,side*.020,-.004),(.023,.008,.008),body)\n # apply shape scale; descendants not distorted\n bpy.context.view_layer.objects.active=a;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)\n b=uv('ACT_gecko_'+label+'_lower',(0,0,0),(.018,.006,.006),a)\n bpy.context.view_layer.objects.active=b;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)\n legs.append((label,a,b,front,side))\ngecko.location=(.243,.910,.036);gecko.rotation_euler.z=-1.35\n# segment placement in body-relative coordinates, +X mesh axis\ndef setseg(o,p,q):\n p,q=Vector(p),Vector(q);o.location=(p+q)/2;o.rotation_euler=(q-p).to_track_quat('X','Z').to_euler()\n # mesh length is .046 upper / .036 lower; stretch limited to keep joints coherent\n o.scale.x=(q-p).length/(.046 if 'upper' in o.name else .036)\ndef gecko_legs_stand():\n for lab,a,b,front,side in legs:\n  x=.035 if front else -.036;p=Vector((x,side*.018,-.003));k=Vector((x+(-.011 if front else .015),side*.043,-.015));q=Vector((x+.006,side*.048,-.033))\n  setseg(a,p,k);b.parent=body;setseg(b,k,q)\ngecko_legs_stand()\nprint('Object count',len(bpy.data.objects))\n\nfor o in [body,head,tail,tailtip,eyes]:print(o.name,'loc',tuple(o.location),'scale',tuple(o.scale),'inv',o.matrix_parent_inverse)\nprint('upper length extents',upper.dimensions)\n\n# Fit the inserted dummies' footprint and restore unscaled metric organic child frames\nbasepos.x+=.009;basepos.y-=.032;rob.location=basepos\nL2=.136;elbow.data.transform(Matrix.Diagonal((1,1,L2/.121,1)));wp.location.z=L2\nfor o in blocks:o.location.y-=.015;o.rotation_euler.z=-.28\nhead.location=(.061,0,.027);head.dimensions=(.066,.058,.05)\ntail.location=(-.071,0,-.003);tail.dimensions=(.082,.028,.026)\nfor o in [head,tail]:\n bpy.context.view_layer.objects.active=o;bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)\ntailtip.matrix_parent_inverse=Matrix.Identity(4);tailtip.location=(-.042,0,0);tailtip.scale=(.031,.007,.007)\neyes.parent=head;eyes.location=(.016,-.023,.012)\ngecko.location=(.235,.910,.041)\n# Add three tiny splayed toes per foot as part of each lower-leg mesh (not extra objects)\nfor lab,a,b,front,side in legs:\n # rebuild lower mesh as a shin+flattened foot, keeping a single articulated object\n pass\npose_arm(initial_wrist,2.28,.034)\nprint('Actor dimensions',head.dimensions,body.dimensions,tail.dimensions)\n\n# Add small web-free toe fans to distal limbs, maintaining the minimal four-leg silhouette\nfor lab,a,b,front,side in legs:\n # limb mesh's local X is shin axis; terminal fans are simple tapered prisms\n vs=[tuple(v.co) for v in b.data.vertices];fs=[tuple(p.vertices) for p in b.data.polygons]\n for k in [-1,0,1]:\n  p=Vector((.017,0,0));q=Vector((.025,k*.005,.001));d=q-p;t=Vector((0,.0015,0));z=Vector((0,0,.0015));idx=len(vs)\n  vs.extend([tuple(p-t-z),tuple(p+t-z),tuple(p+t+z),tuple(p-t+z),tuple(q-t*.6-z*.6),tuple(q+t*.6-z*.6),tuple(q+t*.6+z*.6),tuple(q-t*.6+z*.6)])\n  fs.extend([tuple(idx+j for j in face) for face in [(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]])\n mesh=bpy.data.meshes.new(b.name+'_toed');mesh.from_pydata(vs,[],fs);mesh.update();b.data=mesh\n# animation helpers\nscene=bpy.context.scene\n\ndef sm(t):t=max(0,min(1,float(t)));return t*t*(3-2*t)\ndef lerp(a,b,t):return Vector(a).lerp(Vector(b),t)\ndef keys(o,f,props=('location','rotation_euler','scale')):\n for p in props:o.keyframe_insert(p,frame=f)\n\ndef interp_knots(knots,f):\n if f<=knots[0][0]:return Vector(knots[0][1])\n for (f0,p0),(f1,p1) in zip(knots,knots[1:]):\n  if f<=f1:return lerp(p0,p1,sm((f-f0)/(f1-f0)))\n return Vector(knots[-1][1])\n# tower separated from pots, clear of the robot mounting plate\nstack=Vector((-.082,.646,0));orig=[o.location.copy() for o in blocks]\n# precise wrist/grip-centre kinematics; palm roll cancels base yaw to hold the cubes square\nholdoff=.064\nrest=initial_wrist.copy()\n# complete pick/place schedule: grasp -> vertical extraction -> travel -> lower -> release\njobs=[dict(g=23,rel=38,approach=19,lift=28,over=33),dict(g=49,rel=65,approach=45,lift=54,over=59),dict(g=76,rel=92,approach=72,lift=81,over=86)]\npaths=[]\nfor i,j in enumerate(jobs):\n p=orig[i];dest=stack+Vector((0,0,.025+.05*i));lift=max(.10,dest.z+.053)\n paths.append([(j['g'],p),(j['lift'],(p.x,p.y,lift)),(j['over'],(dest.x,dest.y,lift)),(j['rel'],dest)])\n# Robot wrist trajectory explicitly visits cubes, travels above each placed layer\narmknots=[(1,rest),(12,rest)]\nfor i,j in enumerate(jobs):\n p=orig[i];dest=stack+Vector((0,0,.025+.05*i));\n armknots += [(j['approach']-3,p+Vector((0,0,.12))),(j['approach'],p+Vector((0,0,holdoff))),(j['g'],p+Vector((0,0,holdoff)))]\n armknots += [(f,p+Vector((0,0,holdoff))) for f,p in [(f,Vector(p)) for f,p in paths[i][1:]]]\n armknots += [(j['rel']+2,dest+Vector((0,0,holdoff))),(j['rel']+5,dest+Vector((0,0,.115)))]\n# next job approach timing starts after previous; sort\narmknots=sorted(armknots,key=lambda x:x[0]);armknots += [(101,(-.145,.688,.249)),(126,(-.145,.688,.249)),(139,(-.125,.713,.219)),(168,(-.125,.713,.219))]\n# smooth continuous cubic gecko path, arc-length retimed (one speed envelope per scurry)\ndef catmull(pts,N=280):\n pts=[Vector(p) for p in pts];out=[]\n for j in range(len(pts)-1):\n  p0=pts[max(0,j-1)];p1=pts[j];p2=pts[j+1];p3=pts[min(len(pts)-1,j+2)]\n  for t in np.linspace(0,1,max(4,N//(len(pts)-1)),endpoint=False):out.append((p1*2+(p2-p0)*t+(p0*2-p1*5+p2*4-p3)*t*t+(-p0+p1*3-p2*3+p3)*t*t*t)*.5)\n out.append(pts[-1]);arr=np.array(out);ar=np.r_[0,np.cumsum(np.linalg.norm(np.diff(arr,axis=0),axis=1))];return arr,ar\n\ndef sample_path(path,t):\n arr,ar=path;ds=sm(t)*ar[-1];p=np.array([np.interp(ds,ar,arr[:,k]) for k in range(3)]);i=max(0,min(len(arr)-2,int(np.searchsorted(ar,ds)-1)));dv=arr[i+1]-arr[i];return Vector(p),math.atan2(dv[1],dv[0])\n# approach skirts the FRONT of the right pot; minimum centre clearance 13cm\nstart=Vector((.235,.910,.041));end=Vector((.008,.648,.038))\napproach=catmull([start,(.220,.812,.039),(.144,.737,.038),(.067,.668,.038),end])\n# retreat curls around the pot's right-hand side, finally hidden behind its solid cylinder\nescape=catmull([(.014,.646,.038),(.097,.667,.038),(.207,.734,.038),(.227,.853,.038),(.178,.988,.038),(.068,1.044,.038)])\n# body path and climb, front paws reach upper levels before hind paws\n\ndef gpose(f):\n if f<=92:return start.copy(),-1.35,0\n if f<=113:\n  p,h=sample_path(approach,(f-92)/21);return p,h,0\n if f<=130:\n  t=sm((f-113)/17);p=lerp(end,(-.026,.646,.094),t);return p,math.pi,-math.radians(63)*t\n if f<=137:\n  t=sm((f-130)/7);return lerp((-.026,.646,.094),(-.007,.646,.081),t),math.pi-t*1.7,-math.radians(63)*(1-t)\n if f<=144:\n  t=(f-137)/7;p=lerp((-.007,.646,.081),(.027,.652,.038),t);p.z=.081+(.038-.081)*t+.055*4*t*(1-t)\n  return p,1.4416*(1-sm(t)),0\n if f<=158:\n  p,h=sample_path(escape,(f-144)/14);return p,h,0\n return Vector((.068,1.044,.038)),math.pi,0\n# Continuous gait clock; diagonal-pair contacts, .60 duty factor, 5-frame strides scaled to gecko legs\n# A stance foot stays fixed in world coordinates. Swing trajectories use eased translation and a low sine lift.\nfootmemory={};prevph={};swingstart={};targets={}\nfor f in range(1,169):\n # animate robot and opening\n target=interp_knots(armknots,f)\n down=2.28+(math.pi-2.28)*sm((f-12)/7)\n if f>=128:down=math.pi-(math.pi-1.86)*sm((f-128)/12)\n spread=.034\n for j in jobs:\n  if j['approach']<=f<=j['rel']+2:\n   spread=.034-(.034-.029)*sm((f-j['approach'])/(j['g']-j['approach']))\n   if f>=j['rel']:spread=.029+.008*sm((f-j['rel'])/2)\n pose_arm(target,down,spread)\n # cubes remain at fixed yaw while held by compensating the wrist roll\n palm.rotation_euler.z=yaw.rotation_euler.z+.28\n for o in [yaw,upper,elbow,wp,palm,*fingers]:keys(o,f)\n for i,o in enumerate(blocks):\n  j=jobs[i]\n  if f<j['g']:o.location=orig[i]\n  elif f<=j['rel']:o.location=interp_knots(paths[i],f)\n  else:o.location=stack+Vector((0,0,.025+i*.05))\n  o.rotation_euler=(0,0,-.28)\n  keys(o,f)\n p,h,pitch=gpose(f);gecko.location=p;gecko.rotation_euler=(0,pitch,h)\n moving=(92<f<114) or (144<f<159);climbing=113<f<=137\n body.rotation_euler.z=(math.radians(4)*math.sin((f-92)*math.pi/3)) if moving else math.radians(1)*math.sin(f*.15)\n tail.rotation_euler.z=(.18 if moving else .035)*math.sin(f*.60-1)\n tailtip.rotation_euler.z=(.24 if moving else .06)*math.sin(f*.60-1.8)\n head.rotation_euler.y=.03*math.sin(f*.18)\n if 126<=f<=137:head.rotation_euler.z=-.25*sm((f-126)/8)\n else:head.rotation_euler.z=0\n keys(gecko,f);keys(body,f);keys(head,f);keys(tail,f);keys(tailtip,f)\n bpy.context.view_layer.update()\n M=body.matrix_world.copy();Minv=M.inverted()\n for lab,a,b,front,side in legs:\n  x=.046 if front else -.036\n  hip=Vector((x,side*.018,-.003));nom=Vector((x+(.030 if front else .005),side*.052,-p.z+.003))\n  if not moving and not climbing and not (137<f<=144):\n   foot=M@nom;foot.z=.003\n  elif moving:\n   off=0 if lab in ('LH','RF') else .5\n   phase=((f-92)/5.8+off)%1\n   # touchdown planting, with the next placement looking a half stance ahead along the same path\n   if lab not in footmemory or (lab in prevph and phase<prevph[lab]):\n    pf,hf,_=gpose(min(158,f+1.8));Rz=Matrix.Rotation(hf,4,'Z');nomf=Vector((x+(.029 if front else .005),side*.052,0));footmemory[lab]=pf+Rz.to_3x3()@nomf;footmemory[lab].z=.003\n   if phase<.6:foot=footmemory[lab].copy();swingstart[lab]=foot.copy()\n   else:\n    pf,hf,_=gpose(min(158,f+(1-phase)*5.8+1.5));rot=Matrix.Rotation(hf,4,'Z');goal=pf+rot.to_3x3()@Vector((x+(.029 if front else .005),side*.052,0));goal.z=.003\n    t=(phase-.6)/.4;foot=lerp(swingstart.get(lab,footmemory[lab]),goal,sm(t));foot.z+=.011*math.sin(math.pi*t)\n   prevph[lab]=phase\n  elif climbing:\n   # front feet ascend first, maintaining purchase on the faces; hind feet follow one layer lower\n   foot=M@Vector((x+.007,side*.027,-.022));t=sm((f-(114 if front else 121))/(12 if front else 10))\n   desired=Vector((stack.x+.027,stack.y+side*.018,(.145 if front else .069)))\n   init=Vector((end.x-x-.012,end.y-side*.047,.003))\n   foot=lerp(init,desired,t)\n   # alternate left/right tiny lifting steps along the tower face\n   foot.z+=.003*max(0,math.sin(f*.8+side*math.pi/2))*math.sin(math.pi*t)\n  else:\n   # airborne feet tuck, forefeet extend to land two frames before the hind pair\n   foot=M@Vector((x,side*.035,-.018));foot.z=max(.004,foot.z)\n  q=Minv@foot;k=(hip+q)*.5;k.y+=side*.018;k.x+=(-.010 if front else .010);k.z+=.007\n  setseg(a,hip,k);b.parent=body;setseg(b,k,q)\n  keys(a,f);keys(b,f)\n# linear baked interpolation avoids interframe overshoot at contact boundaries\nfor o in bpy.data.objects:\n if o.animation_data and o.animation_data.action:\n  for fc in o.animation_data.action.fcurves:\n   for kp in fc.keyframe_points:kp.interpolation='LINEAR'\nscene.frame_set(1)\nprint('Stack centre',tuple(stack),'support tops',.05,.10,.15)\nprint('Timeline red 23-38 blue 49-65 yellow 76-92; approach 93-113 climb 114-130 flee 137-158')\n\n# Yellow: a causal edge-pivot topple, ballistic flight, a small bounce and a friction-damped tumble.\nyellow=blocks[2];Rz=Matrix.Rotation(-.28,3,'Z');centre=stack+Vector((0,0,.125));edge=centre+Rz@Vector((-.025,0,-.025))\nangle_release=math.radians(65);release_f=134;omega=8.5\nrelease_pos=edge+Rz@(Matrix.Rotation(-angle_release,3,'Y')@Vector((.025,0,.025)))\n# first ground hit solve numerically, accounting for the rotating cube's support radius\nvfall=Vector((-.46,-.055,.035))\ndef support(a):return .025*(abs(math.cos(a))+abs(math.sin(a)))\ndef flight(t):return release_pos+vfall*t+Vector((0,0,-4.905*t*t))\ntland=0\nfor t in np.linspace(0,.4,4001):\n if flight(t).z<=support(angle_release+omega*t):tland=t;break\nlandframe=release_f+tland*24;landpos=flight(tland);landangle=angle_release+omega*tland\nfor f in range(1,169):\n if f<128:continue\n if f<=134:\n  t=(f-128)/6;angle=angle_release*t*t\n  pos=edge+Rz@(Matrix.Rotation(-angle,3,'Y')@Vector((.025,0,.025)))\n elif f<landframe:\n  t=(f-release_f)/24;angle=angle_release+omega*t;pos=flight(t)\n else:\n  t=(f-landframe)/24\n  # exponential loss of horizontal momentum; roll by distance over effective cube radius\n  dist=.12*(1-math.exp(-t*5.5));pos=landpos+Vector((-dist,-.009*(1-math.exp(-t*5.5)),0))\n  angle=landangle+dist/.032\n  # settle square on a face without skating\n  settle=sm((f-147)/9);angle=angle+(2*math.pi-angle)*settle\n  pos.z=support(angle)\n  if t<.13:pos.z+=.018*4*(t/.13)*(1-t/.13)\n yellow.location=pos;yellow.rotation_euler=(Rz@Matrix.Rotation(-angle,3,'Y')).to_euler();keys(yellow,f)\n# Orient the wrist toward the climbing gecko, rather than turning the entire fixed pedestal.\nfor f in range(128,169):\n scene.frame_set(f);bpy.context.view_layer.update()\n target=head.matrix_world.translation\n direction=target-wp.matrix_world.translation\n # freeze attention on the pot after it disappears\n desired=direction.to_track_quat('Z','Y').to_matrix()\n parentrot=elbow.matrix_world.to_3x3().normalized()\n local=(parentrot.inverted()@desired).to_quaternion();current=wp.rotation_euler.to_quaternion()\n wp.rotation_euler=current.slerp(local,sm((f-128)/11)).to_euler();keys(wp,f,('rotation_euler',))\n# Verify grasp offsets in actual world transforms (all grip positions are baked exactly)\nfor i,j in enumerate(jobs):\n for f in (j['g'],j['lift'],j['rel']):\n  scene.frame_set(f);bpy.context.view_layer.update();grip=wp.matrix_world@Vector((0,0,holdoff));print('Grip error',i,f,round((grip-blocks[i].location).length,5),'blockZ',round(blocks[i].location.z,4))\nprint('Yellow tip starts 128; ballistic release',release_f,'ground impact frame',round(landframe,2),'height',release_pos.z)\nfor f in [93,100,110,130,144,150,158]:\n scene.frame_set(f);p=gecko.location;print('Gecko',f,tuple(round(v,3) for v in p),'pot centre clearance',round(math.hypot(p.x-.07445,p.y-.89977)-.093,3))\nscene.frame_set(1)\n\n# Keep the long-reach yellow pickup physically within the linkage's reach.\nbasepos.x+=.006;rob.location=basepos\npaths[2][1]=(81,Vector((orig[2].x-.053,orig[2].y-.018,.178)))\narmknots=[(1,rest),(12,rest)]\nfor i,j in enumerate(jobs):\n p=orig[i];dest=stack+Vector((0,0,.025+.05*i));high=p+Vector((0,0,.12))\n if i==2:high.x-=.034\n armknots += [(j['approach']-3,high),(j['approach'],p+Vector((0,0,holdoff))),(j['g'],p+Vector((0,0,holdoff)))]\n armknots += [(ff,Vector(pp)+Vector((0,0,holdoff))) for ff,pp in paths[i][1:]]\n armknots += [(j['rel']+2,dest+Vector((0,0,holdoff))),(j['rel']+5,dest+Vector((0,0,.115)))]\narmknots=sorted(armknots,key=lambda x:x[0])+[(101,(-.145,.688,.249)),(126,(-.145,.688,.249)),(139,(-.125,.713,.219)),(168,(-.125,.713,.219))]\nmaxerr=0\nfor f in range(1,169):\n scene.frame_set(f)\n target=interp_knots(armknots,f);down=2.28+(math.pi-2.28)*sm((f-12)/7)\n spread=.034\n for j in jobs:\n  if j['approach']<=f<=j['rel']+2:\n   spread=.034-.005*sm((f-j['approach'])/(j['g']-j['approach']))\n   if f>=j['rel']:spread=.029+.008*sm((f-j['rel'])/2)\n pose_arm(target,down,spread);palm.rotation_euler.z=(yaw.rotation_euler.z+.28)*sm((f-12)/7)\n if f>=128:\n  bpy.context.view_layer.update();dv=head.matrix_world.translation-wp.matrix_world.translation;local=(elbow.matrix_world.to_3x3().normalized().inverted()@dv.to_track_quat('Z','Y').to_matrix()).to_quaternion()\n  wp.rotation_euler=wp.rotation_euler.to_quaternion().slerp(local,sm((f-128)/11)).to_euler()\n for o in [yaw,upper,elbow,wp,palm,*fingers]:keys(o,f)\n if 76<=f<=92:\n  yellow.location=interp_knots(paths[2],f);yellow.rotation_euler=(0,0,-.28);keys(yellow,f)\n for i,j in enumerate(jobs):\n  if j['g']<=f<=j['rel']:\n   bpy.context.view_layer.update();err=((wp.matrix_world@Vector((0,0,holdoff)))-blocks[i].location).length;maxerr=max(err,maxerr)\nprint('Max held-position error after reach fix',round(maxerr,6))\n# Improved flight timing, a continuous retreat and stride length capped to this small animal's legs.\nescape=catmull([(.027,.652,.038),(.101,.674,.038),(.208,.744,.038),(.229,.858,.038),(.181,.995,.038),(.068,1.052,.038)])\ndef gpose(f):\n if f<=92:return start.copy(),-1.35,0\n if f<=113:\n  p,h=sample_path(approach,(f-92)/21);blend=sm((f-92)/5);h=-1.35+(h+1.35)*blend;return p,h,0\n if f<=130:\n  t=sm((f-113)/17);return lerp(end,(-.026,.646,.094),t),math.pi,-math.radians(63)*t\n if f<=137:\n  t=sm((f-130)/7);return lerp((-.026,.646,.094),(-.007,.646,.081),t),math.pi-t*1.7,-math.radians(63)*(1-t)\n if f<=141:\n  t=(f-137)/4;p=lerp((-.007,.646,.081),(.027,.652,.038),t);p.z=.081+(.038-.081)*t+(.5*9.81*(4/24)**2)*t*(1-t)\n  return p,1.4416*(1-sm(t)),0\n if f<=158:\n  p,h=sample_path(escape,(f-141)/17);return p,h,0\n p,h=sample_path(escape,1);return p,h,0\n# per-foot schedule sampled with a distance-limited continuous phase, as in the quadruped analog\nfootmemory={};prevph={};swingstart={};Phi=0;lastp=start.copy()\nfor f in range(1,169):\n scene.frame_set(f);p,h,pitch=gpose(f);v=(p-lastp).length*24;lastp=p.copy()\n moving=(92<f<114) or (141<f<159);climbing=113<f<=137\n # period shrinks as stride length approaches 6cm (gecko-sized analog, not dog constants)\n period=max(2.1,min(7.0,.070/max(v,.02)*24))\n if moving:Phi+=1/period\n gecko.location=p;gecko.rotation_euler=(0,pitch,h)\n body.rotation_euler.z=(.065*math.sin(Phi*2*math.pi)) if moving else .010*math.sin(f*.15)\n tail.rotation_euler.z=(.19 if moving else .035)*math.sin(Phi*2*math.pi-.8) if moving else .035*math.sin(f*.2)\n tailtip.rotation_euler.z=(.26 if moving else .045)*math.sin(Phi*2*math.pi-1.5) if moving else .045*math.sin(f*.2-.8)\n head.rotation_euler.y=.03*math.sin(f*.18);head.rotation_euler.z=-.25*sm((f-126)/8) if 126<=f<=137 else 0\n for o in [gecko,body,head,tail,tailtip]:keys(o,f)\n bpy.context.view_layer.update();M=body.matrix_world.copy();Minv=M.inverted()\n for lab,a,b,front,side in legs:\n  x=.046 if front else -.036;hip=Vector((x,side*.018,-.003));nom=Vector((x+(.030 if front else .005),side*.052,-p.z+.003))\n  if moving:\n   phase=(Phi+(0 if lab in ('LH','RF') else .5))%1\n   if lab not in footmemory or (lab in prevph and phase<prevph[lab]):\n    pf,hf,_=gpose(min(158,f+period*.28));footmemory[lab]=pf+Matrix.Rotation(hf,3,'Z')@Vector((x+(.029 if front else .005),side*.048,0));footmemory[lab].z=.003\n   if phase<.6:foot=footmemory[lab].copy();swingstart[lab]=foot.copy()\n   else:\n    pf,hf,_=gpose(min(158,f+(1-phase+.25)*period));goal=pf+Matrix.Rotation(hf,3,'Z')@Vector((x+(.029 if front else .005),side*.048,0));goal.z=.003;t=(phase-.6)/.4;foot=lerp(swingstart.get(lab,footmemory[lab]),goal,sm(t));foot.z+=.01*math.sin(math.pi*t)\n   prevph[lab]=phase\n  elif climbing:\n   t=sm((f-(114 if front else 121))/(12 if front else 10));desired=Vector((stack.x+.027,stack.y+side*.018,(.145 if front else .069)));init=Vector((end.x-x-.012,end.y-side*.047,.003));foot=lerp(init,desired,t)\n   # front paw slips off the toppling yellow at the exact moment it starts to tip\n   if front and f>=128:\n    if f<=131:foot.x-=.004*(f-128)\n    else:foot=lerp(foot,M@Vector((x+.007,side*.027,-.023)),sm((f-131)/6))\n  elif 137<f<=141:\n   foot=M@Vector((x,side*.035,-.018));foot.z=max(.004,foot.z)\n   if front and f>=140:foot.z=.003\n  else:foot=M@nom;foot.z=.003\n  q=Minv@foot;k=(hip+q)*.5;k.y+=side*.018;k.x+=(-.010 if front else .010);k.z+=.007\n  setseg(a,hip,k);b.parent=body;setseg(b,k,q);keys(a,f);keys(b,f)\n# refresh wrist gecko tracking with new flight path\nfor f in range(128,169):\n scene.frame_set(f);bpy.context.view_layer.update();dv=head.matrix_world.translation-wp.matrix_world.translation;local=(elbow.matrix_world.to_3x3().normalized().inverted()@dv.to_track_quat('Z','Y').to_matrix()).to_quaternion()\n wp.rotation_euler=wp.rotation_euler.to_quaternion().slerp(local,sm((f-128)/11)).to_euler();keys(wp,f,('rotation_euler',))\nfor o in bpy.data.objects:\n if o.animation_data and o.animation_data.action:\n  for fc in o.animation_data.action.fcurves:\n   for kp in fc.keyframe_points:kp.interpolation='LINEAR'\nscene.frame_set(1)\n\n# Bake the carried cube's full matrix from the gripper, including orientation, for exact coupling.\nfor i,j in enumerate(jobs):\n scene.frame_set(j['g']);bpy.context.view_layer.update();relative=palm.matrix_world.inverted()@blocks[i].matrix_world\n for f in range(j['g'],j['rel']+1):\n  scene.frame_set(f);bpy.context.view_layer.update();blocks[i].matrix_world=palm.matrix_world@relative;keys(blocks[i],f)\n# (2026-11-23 fix) The lower leg segments stay parented to the body. Re-parenting them under the stretched\n# (non-uniformly scaled) upper segments needed a sheared local matrix, which matrix_basis cannot hold; the lost shear\n# showed up as a large flat 'splat' blade during the climb and the topple.\n# Bolts are merged into the mounting plate, keeping the scene object count low.\nscene.frame_set(1)\nbolts=[]\nfor xx in [-.061,.061]:\n for yy in [-.034,.034]:\n  ob=cyl('bolt',(basepos.x+xx,basepos.y+yy,.018),.006,.016);bolts.append(ob)\n# join static bolts into one actor mesh, separate from plate to preserve its modifiers\nbolts=join_objs(bolts,'ACT_robot_arm_mount_bolts');mat=bolts.matrix_world.copy();bolts.parent=rob;bolts.matrix_world=mat\nfor o in bpy.data.objects:\n if o.animation_data and o.animation_data.action:\n  for fc in o.animation_data.action.fcurves:\n   for kp in fc.keyframe_points:kp.interpolation='LINEAR'\nprint('Final object count',len(bpy.data.objects))\nscene.frame_set(1)\n\n# Motion-only edit: fixed-size leg IK, rotation continuity, gentle filtering,\n# and uniform 168 -> 240 frame retiming. No geometry or camera edits.\nfrom mathutils import Euler\nN=168\nratio=239.0/167.0\narm_parts=[yaw,upper,elbow,wp,palm,*fingers]\ngecko_parts=[gecko,body,head,tail,tailtip]\nrot_objects=arm_parts+gecko_parts\nrot_samples={o.name:[] for o in rot_objects}\nfeet={lab:[] for lab,a,b,front,side in legs}\npoles={lab:[] for lab,a,b,front,side in legs}\nfixed={}\nprevious={}\nfor ff in range(1,N+1):\n scene.frame_set(ff);bpy.context.view_layer.update()\n for o in rot_objects:\n  e=o.rotation_euler.to_matrix().to_euler('XYZ',previous.get(o.name,o.rotation_euler))\n  previous[o.name]=e.copy();rot_samples[o.name].append(tuple(e))\n for lab,a,b,front,side in legs:\n  feet[lab].append(tuple(b.matrix_world@Vector((.018,0,0))))\n  hip=a.matrix_basis@Vector((-.023,0,0));k=a.matrix_basis@Vector((.023,0,0));q=b.matrix_basis@Vector((.018,0,0))\n  poles[lab].append(tuple(k-(hip+q)*.5))\n  if ff==1:fixed[lab]=(a.scale.copy(),b.scale.copy(),.046*a.scale.x,.036*b.scale.x,hip.copy())\n\ndef soften(arr,sigma):\n arr=np.array(arr,dtype=float);out=np.zeros_like(arr)\n weights=np.exp(-np.arange(-3,4,dtype=float)**2/(2*sigma*sigma));weights/=sum(weights)\n for off,w in zip(range(-3,4),weights):out+=arr[np.clip(np.arange(len(arr))+off,0,len(arr)-1)]*w\n return out\n\n# Smooth compatible joint rotations, not wrapped Euler values. Pin the precise\n# pick/place poses so supporting contacts and release timing stay unchanged.\nfor o in rot_objects:\n raw=np.array(rot_samples[o.name]);filtered=soften(raw,.85 if o in arm_parts or o==gecko else .60)\n anchors=[1,168]\n if o in arm_parts:anchors += [j[k] for j in jobs for k in ('g','rel')]\n if o==gecko:anchors += [92,128,130,158]\n for ff in range(1,N+1):\n  distance=min(abs(ff-a) for a in anchors);weight=sm(distance/2.0)\n  val=raw[ff-1]*(1-weight)+filtered[ff-1]*weight\n  o.rotation_euler=val;keys(o,ff,('rotation_euler',))\n# Mild toe-target smoothing only in the transitions/swing; exactly planted feet\n# retain their support positions. No length channel is used by the new IK.\nfor lab in feet:\n raw=np.array(feet[lab]);flt=soften(raw,.55)\n for i in range(N):\n  if i==0 or i==N-1 or (abs(raw[i,2]-.003)<1e-5 and abs(raw[max(i-1,0),2]-.003)<1e-5 and abs(raw[min(i+1,N-1),2]-.003)<1e-5):flt[i]=raw[i]\n  if i+1 in (128,130):flt[i]=raw[i]\n  flt[i,2]=max(.003,flt[i,2])\n feet[lab]=flt\n poles[lab]=soften(poles[lab],.8)\n\n# Unchanged cube trajectories, ballistic tumble and all event timings are retimed\n# along with the actors. Cubics remove the old baked linear velocity corners.\nfor o in bpy.data.objects:\n if o.animation_data and o.animation_data.action:\n  for fc in o.animation_data.action.fcurves:\n   for kp in fc.keyframe_points:\n    for co in (kp.co,kp.handle_left,kp.handle_right):co.x=1+(co.x-1)*ratio\n    kp.interpolation='BEZIER';kp.handle_left_type='AUTO_CLAMPED';kp.handle_right_type='AUTO_CLAMPED'\n   fc.update()\n\ndef sample(arr,t):\n # Interpolating Hermite, retaining exact stored contact samples.\n t=max(0,min(N-1,t-1));i=min(N-2,int(t));u=t-i\n p0=Vector(arr[i]);p1=Vector(arr[i+1]);m0=(Vector(arr[min(N-1,i+1)])-Vector(arr[max(0,i-1)]))*.5;m1=(Vector(arr[min(N-1,i+2)])-Vector(arr[i]))*.5\n return p0*(2*u**3-3*u*u+1)+m0*(u**3-2*u*u+u)+p1*(-2*u**3+3*u*u)+m1*(u**3-u*u)\n\n# Remove stretchy baked limb curves. Meshes, hierarchy and frame-one dimensions\n# are untouched; each shin/thigh now has one immutable scale for the whole clip.\nfor lab,a,b,front,side in legs:\n a.animation_data_clear();b.animation_data_clear()\n a.scale=fixed[lab][0];b.scale=fixed[lab][1]\nlastrot={}\nmax_length_error=0.0\nfor ff in range(1,241):\n oldf=1+(ff-1)/ratio\n scene.frame_set(ff);bpy.context.view_layer.update();M=body.matrix_world.copy();Mi=M.inverted()\n for lab,a,b,front,side in legs:\n  ascale,bscale,l1,l2,hip=fixed[lab];qworld=sample(feet[lab],oldf);qworld.z=max(.003,qworld.z)\n  topworld=M@hip;limit=(l1+l2)*.9999\n  delta=qworld-topworld\n  if delta.length>limit:\n   # Keep the table contact plane rather than lifting an unreachable planted paw.\n   if qworld.z<.006 and abs(delta.z)<limit:\n    xy=Vector((delta.x,delta.y,0));r=math.sqrt(max(1e-8,limit*limit-delta.z*delta.z))\n    if xy.length>r:xy*=r/xy.length\n    qworld=topworld+Vector((xy.x,xy.y,delta.z))\n   elif 114<=oldf<=131 and abs(qworld.x-(stack.x+.027))<.016 and abs(delta.x)<limit:\n    yz=Vector((0,delta.y,delta.z));r=math.sqrt(max(1e-8,limit*limit-delta.x*delta.x))\n    if yz.length>r:yz*=r/yz.length\n    qworld=topworld+Vector((delta.x,yz.y,yz.z))\n   else:qworld=topworld+delta.normalized()*limit\n  q=Mi@qworld;d=q-hip;length=max(abs(l1-l2)+1e-5,min(limit,d.length));axis=d.normalized();q=hip+axis*length\n  pole=sample(poles[lab],oldf);pole-=axis*pole.dot(axis)\n  if pole.length<1e-7:pole=Vector((0,side,1))-axis*Vector((0,side,1)).dot(axis)\n  pole.normalize();along=(l1*l1-l2*l2+length*length)/(2*length);height=math.sqrt(max(0,l1*l1-along*along));k=hip+axis*along+pole*height\n  for ob,pt,qt,scale in [(a,hip,k,ascale),(b,k,q,bscale)]:\n   ob.location=(pt+qt)*.5\n   quat=(qt-pt).to_track_quat('X','Z');ob.rotation_euler=quat.to_euler('XYZ',lastrot.get(ob.name,ob.rotation_euler));lastrot[ob.name]=ob.rotation_euler.copy()\n   ob.scale=scale;keys(ob,ff,('location','rotation_euler'))\n  max_length_error=max(max_length_error,abs((k-hip).length-l1),abs((q-k).length-l2))\n\n# Restore exact carried-object coupling after rotation smoothing. Use the original\n# grasp-relative transform at each unchanged grasp pose, and bake fractional event\n# boundaries as well as integer frames. Nothing about the free topple is changed.\nfor i,j in enumerate(jobs):\n fg=1+(j['g']-1)*ratio;fr=1+(j['rel']-1)*ratio\n scene.frame_set(int(fg),subframe=fg-int(fg));bpy.context.view_layer.update();relative=palm.matrix_world.inverted()@blocks[i].matrix_world\n for ff in sorted(set([fg,fr]+list(range(math.ceil(fg),math.floor(fr)+1)))):\n  scene.frame_set(int(ff),subframe=ff-int(ff));bpy.context.view_layer.update();blocks[i].matrix_world=palm.matrix_world@relative;keys(blocks[i],ff)\nfor o in bpy.data.objects:\n if o.animation_data and o.animation_data.action:\n  for fc in o.animation_data.action.fcurves:\n   for kp in fc.keyframe_points:\n    kp.interpolation='BEZIER';kp.handle_left_type='AUTO_CLAMPED';kp.handle_right_type='AUTO_CLAMPED'\n   fc.update()\nprint('EDIT: 168 -> 240, frame-one held; maximum rigid IK length error',max_length_error)\nprint('Fixed thigh/shin lengths:',[(lab,round(fixed[lab][2],6),round(fixed[lab][3],6)) for lab,a,b,front,side in legs])\nprint('New grasp/release frames:',[(round(1+(j['g']-1)*ratio,3),round(1+(j['rel']-1)*ratio,3)) for j in jobs])\nscene.frame_set(1)\n\n# Motion-only collision correction; all camera, meshes and other actor curves retained.\nfrom scipy.optimize import minimize\n\n# Curl the existing tail about its attachment only while it clears the tower\n# during the turn-away. This avoids changing the accepted retreat path to make\n# room for a straight tail. Mesh dimensions and hierarchy are unchanged.\ntail_rots=[]\nfor f in range(1,241):\n scene.frame_set(f);tail_rots.append(tail.rotation_euler.copy())\nfor fc in list(tail.animation_data.action.fcurves):\n if fc.data_path in ('location','rotation_euler'):tail.animation_data.action.fcurves.remove(fc)\nfor f in range(1,241):\n scene.frame_set(f);tail.rotation_euler=tail_rots[f-1]\n w=1.25*sm((f-190)/8)*(1-sm((f-207)/9))\n if w:\n  attachment=Vector((-.033,0,-.003))\n  tail.location=attachment+Matrix.Rotation(w,3,'Z')@(Vector((-.071,0,-.003))-attachment)\n  tail.rotation_euler.z+=w\n  keys(tail,f,('location','rotation_euler'))\n else:\n  tail.location=(-.071,0,-.003);keys(tail,f,('location','rotation_euler'))\n\n# Cache the accepted motion before replacing any curves.\nframes=[]\nfor f in range(1,241):\n scene.frame_set(f);bpy.context.view_layer.update()\n frames.append(dict(root=gecko.location.copy(), M=body.matrix_world.copy(),\n  blocks=[o.matrix_world.copy() for o in blocks],\n  parts=[(o, o.matrix_world.copy()) for o in (body,head,tail,tailtip,eyes)],\n  limb={lab:(a.matrix_basis.copy(),b.matrix_basis.copy()) for lab,a,b,front,side in legs},\n  head=head.matrix_basis.copy()))\n\n# Conservative separating face clearance of the actual existing meshes. Only\n# the approach/climb needs a body correction; no height, timing or heading edits.\nshift=np.zeros(240)\nfor i,fr in enumerate(frames):\n if not 145<=i+1<=220:continue\n need=0.\n for bm in fr['blocks']:\n  bi=bm.inverted();normal=bm.to_3x3().normalized()@Vector((1,0,0))\n  for ob,om in fr['parts']:\n   vv=np.array([tuple(bi@(om@v.co)) for v in ob.data.vertices])\n   # Cubes have applied size in the mesh (5cm).\n   bb=np.array([tuple(v.co) for v in blocks[0].data.vertices]);half=np.max(np.abs(bb),axis=0)\n   if vv[:,1].min()>half[1]+.001 or vv[:,1].max()<-half[1]-.001:continue\n   if vv[:,2].min()>half[2]+.001 or vv[:,2].max()<-half[2]-.001:continue\n   if vv[:,0].max()<-half[0]:continue\n   need=max(need,(half[0]+.0015-vv[:,0].min())/max(.7,normal.x))\n shift[i]=max(0.,need)\n# Anticipatory smooth majorant: never smooth a clearance into an obstacle.\nfor _ in range(2):\n raw=shift.copy()\n for i in range(240):\n  shift[i]=max(raw[max(0,i-6):min(240,i+7)]-.00055*(np.arange(max(0,i-6),min(240,i+7))-i)**2)\nshift=np.maximum(0,shift)\nfor fc in list(gecko.animation_data.action.fcurves):\n if fc.data_path=='location':gecko.animation_data.action.fcurves.remove(fc)\nfor i,fr in enumerate(frames):\n if shift[i]>0:\n  gecko.location=fr['root']+Vector((float(shift[i]),0,0));keys(gecko,i+1,('location',))\n # Bake all frames to preserve original trajectory outside corrected interval.\n else:gecko.location=fr['root'];keys(gecko,i+1,('location',))\n\n# Same rigid limb meshes and immutable scales. Optimize only joint angles and\n# attachment locations; surface samples include triangle interiors and toes.\ndef points_mesh(ob):\n v=np.array([tuple(v.co) for v in ob.data.vertices]);pts=list(v)\n for p in ob.data.polygons:\n  pv=v[list(p.vertices)];pts.append(pv.mean(axis=0))\n  for a,b in zip(pv,np.roll(pv,-1,axis=0)):pts.append((a+b)*.5)\n return np.unique(np.round(pts,8),axis=0)\nmeshes={o.name:points_mesh(o) for lab,a,b,front,side in legs for o in (a,b)}\ndef rotation(d):\n # Equivalent track X/up Z basis, avoiding an angle wrapping degree of freedom.\n x=d/np.linalg.norm(d);y=np.cross([0,0,1.],x)\n if np.linalg.norm(y)<1e-7:y=np.cross([0,1.,0],x)\n y/=np.linalg.norm(y);z=np.cross(x,y)\n return np.stack([x,y,z],axis=1)\ndef transform_seg(v,p,q):return v@rotation(q-p).T+(p+q)*.5\n\n# Interpolate stored original limb poses and original cube/head transforms by\n# evaluating the unchanged accepted channels at half frames before overwriting.\nlimb_grid=np.arange(1.,240.001,.5)\nref_frames=[]\nfor ff in limb_grid:\n scene.frame_set(int(ff),subframe=float(ff%1));bpy.context.view_layer.update()\n ref_frames.append(dict(limb={lab:(a.matrix_basis.copy(),b.matrix_basis.copy()) for lab,a,b,front,side in legs},blocks=[o.matrix_world.copy() for o in blocks]))\nlast={};results=[];fail=[];worst=0\nfor ii,fr in enumerate(ref_frames):\n f=float(limb_grid[ii]);i=int(f)-1\n scene.frame_set(int(f),subframe=f%1);bpy.context.view_layer.update()\n M=body.matrix_world.copy();Mn=np.array(M);headinv=np.array(head.matrix_basis.inverted());boxes=[np.array(bm.inverted()@M) for bm in fr['blocks']]\n blend=1.\n frameout={}\n for lab,a,b,front,side in legs:\n  asc,bsc,L1,L2,H=fixed[lab];H=np.array(H,dtype=float)\n  am,bm=fr['limb'][lab]\n  K=np.array(am@Vector((.023,0,0)));Q=np.array(bm@Vector((.018,0,0)))\n  # Preserve the original world toe targets while the torso backs away from a cube.\n  Q-=np.array(M.to_3x3().inverted()@Vector((float(np.interp(f,np.arange(1,241),shift)),0,0)))\n  # Surface attachment, rather than burying the proximal joint in the trunk.\n  H[1]=side*(.0215 if not front else .018)\n  if front:\n   avoid=sm((f-174)/10)*(1-sm((f-197)/9))\n   H[0]-=.006*avoid;H[2]-=.006*avoid;H[1]+=side*.002*avoid\n  va=meshes[a.name]*np.array(asc);vb=meshes[b.name]*np.array(bsc)\n  if f<=120 and front:\n   frameout[lab]=(am,bm);continue\n  preferred=K.copy()\n  qref=Q.copy();qref[1]=side*max(side*Q[1],.031)\n  # At the tower retain surface contact on the ORIGINAL rotated cube, not a\n  # point in the cube volume. Contact is made by the toe fan, not its ankle.\n  def geom(x):\n   k=x[:3];q=x[3:];return transform_seg(va,H,k),transform_seg(vb,k,q)\n  def cons(x):\n   v1,v2=geom(x);v=np.concatenate((v1,v2))\n   # Existing body's true ellipsoid; head has its own animated coordinate frame.\n   trunk=np.sum((v/np.array([.058,.025,.021]))**2,axis=1)-1.008\n   hv=v@headinv[:3,:3].T+headinv[:3,3]\n   hclear=np.sum((hv/np.array([.033,.029,.025]))**2,axis=1)-1.008\n   # Floor and oriented box clearance, in metres scaled to condition the solver.\n   w=v@Mn[:3,:3].T+Mn[:3,3]\n   cs=[trunk,hclear,(w[:,2]-.00015)*100,\n       np.array([(side*x[1]-.031)*100,(side*x[4]-.026)*100])]\n   for bt in boxes:\n    for vv in (v1,v2):\n     bv=vv@bt[:3,:3].T+bt[:3,3]\n     gaps=np.r_[np.min(bv-.025,axis=0),np.min(-bv-.025,axis=0)]\n     cs.append(np.array([np.max(gaps)*100-.04]))\n   return np.concatenate(cs)\n  def eq(x):return np.array([(np.linalg.norm(x[:3]-H)-L1)*100,(np.linalg.norm(x[3:]-x[:3])-L2)*100])\n  old=last.get(lab,np.r_[preferred,qref]);ref=np.r_[preferred,qref]\n  def obj(x):\n   return np.sum(((x-ref)*np.array([1,1,1,2.5,2.5,2.5])*100)**2)+2.0*np.sum(((x-old)*100)**2)\n  x0=np.r_[preferred,qref]\n  # Continuous two-bone outward bend as the feasible warm start.\n  d=qref-H;dist=np.clip(np.linalg.norm(d),abs(L1-L2)+.0002,L1+L2-.0002);axis=d/np.linalg.norm(d)\n  qref=H+dist*axis;pole=np.array([-.15 if front else .15,side,-.15]);pole-=axis*np.dot(pole,axis);pole/=np.linalg.norm(pole)\n  along=(L1*L1-L2*L2+dist*dist)/(2*dist);k=H+axis*along+pole*np.sqrt(max(0,L1*L1-along*along));x0=np.r_[k,qref]\n  if lab in last:x0=old.copy()\n  opt=minimize(obj,x0,method='SLSQP',constraints=[{'type':'eq','fun':eq},{'type':'ineq','fun':cons}],options={'maxiter':85,'ftol':1e-8})\n  x=opt.x;gap=float(cons(x).min());err=float(np.max(np.abs(eq(x))))\n  if gap<-.0001 or err>.0001:\n   starts=[old, np.r_[H+np.array([0,side*L1,0]), H+np.array([0,side*(L1+.02),-.025])], np.r_[H+np.array([-.015,side*.03,-.015]),H+np.array([-.02,side*.05,-.03])]]\n   for trial in starts:\n    retry=minimize(obj,trial,method='SLSQP',constraints=[{'type':'eq','fun':eq},{'type':'ineq','fun':cons}],options={'maxiter':160,'ftol':1e-9})\n    gg=float(cons(retry.x).min());ee=float(np.max(np.abs(eq(retry.x))))\n    if gg>=-.0001 and ee<.0001:\n     x=retry.x;gap=gg;err=ee;break\n  if gap<-.004 or err>.001:fail.append((f,lab,round(gap,5),round(err,6)))\n  last[lab]=x.copy();worst=min(worst,gap)\n  kk,qq=Vector(x[:3]),Vector(x[3:]);hh=Vector(H)\n  out=[]\n  for ob,p,q,sc in [(a,hh,kk,asc),(b,kk,qq,bsc)]:\n   ob.location=(p+q)*.5;ob.rotation_euler=(q-p).to_track_quat('X','Z').to_euler();ob.scale=sc\n   out.append(ob.matrix_basis.copy())\n  frameout[lab]=tuple(out)\n results.append(frameout)\n\n# Bake compatible rotations, preserving frame one and constant segment scales.\nprev={}\nfor ob in [o for lab,a,b,front,side in legs for o in (a,b)]:\n ob.animation_data_clear()\nfor i,res in enumerate(results):\n for lab,a,b,front,side in legs:\n  for ob,mat in zip((a,b),res[lab]):\n   ob.location=mat.translation;ob.rotation_euler=mat.to_quaternion().to_euler('XYZ',prev.get(ob.name,ob.rotation_euler));prev[ob.name]=ob.rotation_euler.copy()\n   keys(ob,float(limb_grid[i]),('location','rotation_euler'))\nfor ob in [gecko]+[o for lab,a,b,front,side in legs for o in (a,b)]:\n for fc in ob.animation_data.action.fcurves:\n  for kp in fc.keyframe_points:\n   kp.interpolation='BEZIER';kp.handle_left_type='AUTO_CLAMPED';kp.handle_right_type='AUTO_CLAMPED'\n  fc.update()\nprint('Collision correction maximum torso setback:',round(float(shift.max()),5))\nnp.savez('<run_dir>/solve_info.npz',shift=shift)\nprint('Solver failures',len(fail),fail[:35], 'worst',worst)\nscene.frame_set(1)\n\nfrom mathutils.bvhtree import BVHTree\ndef tree(o):return BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[list(p.vertices) for p in o.data.polygons])\ncol={};maxscale=0.;maxjoint=0.;maxjf=0\nfor step in range(0,479):\n ft=1+step*.5;scene.frame_set(int(ft),subframe=ft-int(ft));bpy.context.view_layer.update()\n gs=[body,head,tail,tailtip,eyes]+[o for lab,a,b,front,side in legs for o in (a,b)]\n ts={o.name:tree(o) for o in gs+blocks}\n pairs=[(o,bl) for o in gs for bl in blocks]+[(o,bb) for lab,a,b,front,side in legs for o in (a,b) for bb in (body,head)]\n for a,b in pairs:\n  if ts[a.name].overlap(ts[b.name]):col.setdefault((a.name,b.name),[]).append(ft)\n for lab,a,b,front,side in legs:\n  maxscale=max(maxscale,(a.scale-fixed[lab][0]).length,(b.scale-fixed[lab][1]).length)\n  err=((a.matrix_basis@Vector((.023,0,0)))-(b.matrix_basis@Vector((-.018,0,0)))).length\n  if err>maxjoint:maxjoint=err;maxjf=ft\nprint('BVH surface intersection audit (half-frame intervals):',[(p,len(fs),min(fs),max(fs)) for p,fs in col.items()])\nprint('Scale drift',maxscale,'maximum elbow separation',maxjoint,'at',maxjf)\nprint('Root correction samples',[(f,round(float(shift[f-1]),4)) for f in range(150,221,5)])\nscene.frame_set(1)"
    },
    "motion_ref": "media/ix_e0_mref.mp4",
    "video": "media/ix_e0_video.mp4"
   },
   {
    "label": "Edit 1",
    "short": "yellow block first",
    "instruction": "Update the sequence so that the yellow block is picked up and put at the bottom first.",
    "program": {
     "kind": "edit",
     "code": "from pathlib import Path\nimport pickle\nbase_source=Path('<run_dir>/base_accepted.py').read_text()\nbase_source=base_source.replace('stack=Vector((-.082,.646,0));orig=[o.location.copy() for o in blocks]','blocks=[blocks[2],blocks[0],blocks[1]]\\nstack=Vector((-.082,.646,0));orig=[o.location.copy() for o in blocks]')\nexec(compile(base_source,'accepted_scene.py','exec'))\n# Restore the validated, fixed-size limb animation without repeating its solver.\ncache=pickle.loads(Path('<run_dir>/edited_curve_cache.pkl').read_bytes())\nfor name,curves in cache.items():\n ob=bpy.data.objects[name];ob.animation_data_clear();ob.animation_data_create();act=bpy.data.actions.new(name+'_edited');ob.animation_data.action=act\n for path,idx,pts in curves:\n  fc=act.fcurves.new(path,index=idx);fc.keyframe_points.add(len(pts))\n  for kp,(co,hl,hr,interp,hlt,hrt) in zip(fc.keyframe_points,pts):\n   kp.co=co;kp.interpolation=interp;kp.handle_left_type=hlt;kp.handle_right_type=hrt;kp.handle_left=hl;kp.handle_right=hr\n  fc.update()\n# Scales are constant channels in the cache except for the rigid limbs, whose\n# immutable scales are restored from the original frame-one measurements.\nfor lab,a,b,front,side in legs:\n a.scale=(.038620/ .046 if not front else .036882/.046,1,1)\n b.scale=(.025642/ .036 if not front else .035018/.036,1,1)\nratio=239/167\nfrom scipy.interpolate import PchipInterpolator\n# Replan only the tool clearance in the changed pick phase. Preserve all event\n# frames and cube landing positions; wrist stays square during each grasp.\nkn=[(1,rest),(12,rest)]\nfor i,j in enumerate(jobs):\n p=orig[i];dest=stack+Vector((0,0,.025+.05*i))\n kn.extend([(j['approach']-3,p+Vector((0,0,.130))), (j['approach'],p+Vector((0,0,.070))), (j['g'],p+Vector((0,0,.070)))])\n kn.extend([(ff,Vector(pp)+Vector((0,0,.070))) for ff,pp in paths[i][1:]])\n kn.extend([(j['rel']+2,dest+Vector((0,0,.070))),(j['rel']+5,dest+Vector((0,0,.115)))])\nkn=sorted(kn,key=lambda x:x[0]);kn.append((101,Vector((-.145,.688,.249))))\ncurve=PchipInterpolator([x[0] for x in kn],np.array([x[1] for x in kn]),axis=0)\narm_parts=[yaw,upper,elbow,wp,palm,*fingers]\n# Store the original idle/attention channels so that they remain identical.\nlastrot={}\nfor ff in np.arange(1.,144.001,.25):\n oldf=1+(ff-1)/ratio\n if oldf>100.9:continue\n scene.frame_set(int(ff),subframe=ff%1)\n if oldf<=12:continue\n target=Vector(curve(oldf));down=2.28+(math.pi-2.28)*sm((oldf-12)/4)\n spread=.034+(.050-.034)*sm((oldf-12)/4)\n for j in jobs:\n  if j['approach']<=oldf<=j['rel']+2:\n   spread=.050-(.050-.04015)*sm((oldf-j['approach'])/(j['g']-j['approach']))\n   if oldf>=j['rel']:spread=.04015+(.050-.04015)*sm((oldf-j['rel'])/2)\n pose_arm(target,down,spread);palm.rotation_euler.z=(yaw.rotation_euler.z+.28)*sm((oldf-12)/4)\n for ob in arm_parts:\n  ob.rotation_euler=ob.rotation_euler.to_matrix().to_euler('XYZ',lastrot.get(ob.name,ob.rotation_euler));lastrot[ob.name]=ob.rotation_euler.copy();keys(ob,ff,('location','rotation_euler'))\n # Carried blocks use the exact gripper transform, with rigid square grip.\n bpy.context.view_layer.update()\n for i,j in enumerate(jobs):\n  if j['g']<=oldf<=j['rel']:\n   blocks[i].location=wp.matrix_world@Vector((0,0,.070));blocks[i].rotation_euler=(0,0,-.28);keys(blocks[i],ff,('location','rotation_euler'))\n# Re-key exact grasp/release boundaries and the independent resting cubes.\nfor i,j in enumerate(jobs):\n o=blocks[i]\n # Remove only pick/place channels through release; preserve the later topple.\n for fc in o.animation_data.action.fcurves:\n  if fc.data_path in ('location','rotation_euler'):\n   for kp in list(fc.keyframe_points):\n    if kp.co.x<=1+(j['rel']-1)*ratio+0.01:fc.keyframe_points.remove(kp,fast=True)\n for oldf in sorted(set([1.,float(j['g']),float(j['rel'])]+list(np.arange(j['g'],j['rel'],.125)))):\n  ff=1+(oldf-1)*ratio;scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n  if oldf<j['g']:o.location=orig[i]\n  else:o.location=wp.matrix_world@Vector((0,0,.070))\n  o.rotation_euler=(0,0,-.28);keys(o,ff,('location','rotation_euler'))\n# Preserve frame-one. Smoothly curl the tail up as the trunk pitches for climbing.\nfor ff in np.arange(1.,240.001,.5):\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n w=sm((ff-161)/10)*(1-sm((ff-193)/8))\n if w>0:\n  tail.rotation_euler.y-=.90*w;keys(tail,ff,('rotation_euler',))\nfor ob in arm_parts+blocks+[tail]:\n for fc in ob.animation_data.action.fcurves:\n  for kp in fc.keyframe_points:\n   kp.interpolation='BEZIER';kp.handle_left_type='AUTO_CLAMPED';kp.handle_right_type='AUTO_CLAMPED'\n  fc.update()\nscene.frame_set(1)\nprint('Order', [o.name for o in blocks], 'event frames',[(1+(j['g']-1)*ratio,1+(j['rel']-1)*ratio) for j in jobs])\n\n# Remove obsolete fractional samples inside the freshly solved arm interval.\nfor ob in arm_parts:\n for fc in ob.animation_data.action.fcurves:\n  if fc.data_path in ('location','rotation_euler'):\n   for kp in list(fc.keyframe_points):\n    f=kp.co.x\n    if 17<f<144 and abs(f*4-round(f*4))>1e-4:fc.keyframe_points.remove(kp,fast=True)\n   fc.update()\n# Tail correction is computed from untouched reference samples, never recursively.\ntail.animation_data_clear();tail.animation_data_create();tail.animation_data.action=bpy.data.actions.new('tail_surface_clearance')\nfor path,idx,pts in cache[tail.name]:\n fc=tail.animation_data.action.fcurves.new(path,index=idx);fc.keyframe_points.add(len(pts))\n for kp,(co,hl,hr,interp,hlt,hrt) in zip(fc.keyframe_points,pts):\n  kp.co=co;kp.interpolation=interp;kp.handle_left_type=hlt;kp.handle_right_type=hrt;kp.handle_left=hl;kp.handle_right=hr\n fc.update()\nrawtail=[]\nfor ff in np.arange(1.,240.001,.5):\n scene.frame_set(int(ff),subframe=ff%1);rawtail.append(tail.rotation_euler.copy())\nfor ii,ff in enumerate(np.arange(1.,240.001,.5)):\n tail.rotation_euler=rawtail[ii];tail.rotation_euler.y+=1.1*sm((ff-159)/12)*(1-sm((ff-193)/9));keys(tail,ff,('rotation_euler',))\nfrom mathutils.bvhtree import BVHTree\ndef tree(o):return BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[list(p.vertices) for p in o.data.polygons])\ndef audit_motion():\n col={};below={}\n for step in range(479):\n  ft=1+step*.5;scene.frame_set(int(ft),subframe=ft%1);bpy.context.view_layer.update()\n  gs=[body,head,tail,tailtip,eyes]+[o for lab,a,b,front,side in legs for o in (a,b)]\n  os=gs+blocks+[palm,wp,*fingers];ts={o.name:tree(o) for o in os}\n  pairs=[(a,b) for i,a in enumerate(blocks) for b in blocks[i+1:]]+[(a,b) for a in blocks+gs for b in [palm,wp,*fingers]]+[(a,b) for a in gs for b in blocks]+[(o,bb) for lab,a,b,front,side in legs for o in (a,b) for bb in (body,head)]\n  for a,b in pairs:\n   if ts[a.name].overlap(ts[b.name]):col.setdefault((a.name,b.name),[]).append(ft)\n  for o in gs+blocks+fingers:\n   z=min((o.matrix_world@v.co).z for v in o.data.vertices)\n   if z<-.0001:below.setdefault(o.name,[]).append((ft,z))\n print('Collisions',[(p,len(fs),min(fs),max(fs)) for p,fs in col.items()])\n print('Below table',[(p,len(fs),min(z for f,z in fs),fs[:2]) for p,fs in below.items()])\n return col,below\ncol,below=audit_motion()\nscene.frame_set(1)\n\n# Re-bake rigid carry AFTER removal of obsolete arm samples. Hold all rests\n# exactly flat, removing the old grasp interpolation that entered the table.\nfor i,j in enumerate(jobs):\n ob=blocks[i];gr=1+(j['g']-1)*ratio;rel=1+(j['rel']-1)*ratio\n for fc in ob.animation_data.action.fcurves:\n  if fc.data_path in ('location','rotation_euler'):\n   for kp in list(fc.keyframe_points):\n    if kp.co.x<180:fc.keyframe_points.remove(kp,fast=True)\n samples=sorted(set(list(np.arange(1.,180.,.25))+[gr,rel]))\n for ff in samples:\n  scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n  if ff<gr:ob.location=orig[i]\n  elif ff<=rel:ob.location=wp.matrix_world@Vector((0,0,.070))\n  else:ob.location=stack+Vector((0,0,.025+.05*i))\n  ob.rotation_euler=(0,0,-.28);keys(ob,ff,('location','rotation_euler'))\n# Later free tumble: only remove support penetration, preserving its x/y path.\nobs=blocks\nraw=[]\nfor ff in np.arange(180.,240.001,.25):\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n ob=blocks[2];z=min((ob.matrix_world@v.co).z for v in ob.data.vertices)\n # top block must stay outside the second cube before it leaves its footprint.\n other=blocks[1];mi=other.matrix_world.inverted();v=[mi@(ob.matrix_world@x.co) for x in ob.data.vertices]\n # separating planes: once all vertices are left of the edge it is in free fall.\n if max(p.x for p in v)>-.025 and min(p.x for p in v)<.025 and min(p.z for p in v)<.025:\n  corr=.025-min(p.z for p in v)+.00002\n else:corr=0\n loc=ob.location.copy();loc.z+=max(0.,-z,corr);raw.append((ff,loc))\nfor ff,loc in raw:blocks[2].location=loc;keys(blocks[2],ff,('location',))\n# Rigid two-link toe-height correction on the initial standing forelegs.\nrawlegs=[]\nfor ff in np.arange(1.,121.,.5):\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n M=body.matrix_world.copy();Mi=M.inverted();entries=[]\n for lab,a,b,front,side in legs:\n  if not front:continue\n  H=a.matrix_basis@Vector((-.023,0,0));K=a.matrix_basis@Vector((.023,0,0));Q=b.matrix_basis@Vector((.018,0,0));L1g=(K-H).length;L2g=(Q-K).length\n  dz=.0019*sm((ff-1)/4)\n  Q+=Mi.to_3x3()@Vector((0,0,dz));d=Q-H;length=d.length;axis=d.normalized();pole=K-(H+Q)*.5;pole-=axis*pole.dot(axis);pole.normalize()\n  along=(L1g**2-L2g**2+length**2)/(2*length);k=H+axis*along+pole*math.sqrt(max(0,L1g**2-along**2))\n  entries.append((a,b,H,k,Q))\n rawlegs.append((ff,entries))\nprev={}\nfor ff,entries in rawlegs:\n for a,b,H,K,Q in entries:\n  for ob,p,q in [(a,H,K),(b,K,Q)]:\n   ob.location=(p+q)*.5;ob.rotation_euler=(q-p).to_track_quat('X','Z').to_euler('XYZ',prev.get(ob.name,ob.rotation_euler));prev[ob.name]=ob.rotation_euler.copy();keys(ob,ff,('location','rotation_euler'))\ncol,below=audit_motion()\nprint('Collision frames',col)\nscene.frame_set(1)\n\n# Resolve approach clearance by grasping the other pair of cube faces.\n# Also remove the inherited overlapping retreat/next-approach knots.\nkn=[(1,rest),(12,rest)]\nfor i,j in enumerate(jobs):\n p=orig[i];dest=stack+Vector((0,0,.025+.05*i))\n kn.extend([(j['approach']-1,p+Vector((0,0,.135))), (j['approach']+1,p+Vector((0,0,.070))), (j['g'],p+Vector((0,0,.070)))])\n kn.extend([(ff,Vector(pp)+Vector((0,0,.070))) for ff,pp in paths[i][1:]])\n kn.extend([(j['rel']+1,dest+Vector((0,0,.070))),(j['rel']+3,dest+Vector((0,0,.135)))])\nkn.append((101,Vector((-.145,.688,.249))));kn.sort(key=lambda x:x[0])\ncurve=PchipInterpolator([x[0] for x in kn],np.array([x[1] for x in kn]),axis=0)\nfor ob in arm_parts:\n for fc in ob.animation_data.action.fcurves:\n  if fc.data_path in ('location','rotation_euler'):\n   for kp in list(fc.keyframe_points):\n    if 1+11*ratio<kp.co.x<1+100*ratio:fc.keyframe_points.remove(kp,fast=True)\n   fc.update()\nlastrot={}\nfor ff in sorted(set(list(np.arange(17.,144.001,.25))+[1+(v-1)*ratio for j in jobs for v in (j['g'],j['rel'])]+[1+100*ratio])):\n oldf=1+(ff-1)/ratio\n if oldf>101:continue\n target=Vector(curve(oldf));down=2.28+(math.pi-2.28)*sm((oldf-12)/4)\n spread=.034+(.044-.034)*sm((oldf-12)/4)\n for j in jobs:\n  if j['approach']+1<=oldf<=j['rel']+1:\n   spread=.044-(.044-.04015)*sm((oldf-j['approach']-1)/(j['g']-j['approach']-1))\n   if oldf>=j['rel']:spread=.04015+(.044-.04015)*sm(oldf-j['rel'])\n pose_arm(target,down,spread)\n palm.rotation_euler.z=(yaw.rotation_euler.z+.28+math.pi/2*(1-sm((oldf-96)/5)))*sm((oldf-12)/4)\n for ob in arm_parts:\n  ob.rotation_euler=ob.rotation_euler.to_matrix().to_euler('XYZ',lastrot.get(ob.name,ob.rotation_euler));lastrot[ob.name]=ob.rotation_euler.copy();keys(ob,ff,('location','rotation_euler'))\n# Correct the rigid transforms to the final arm animation.\nfor i,j in enumerate(jobs):\n ob=blocks[i];gr=1+(j['g']-1)*ratio;rel=1+(j['rel']-1)*ratio\n for fc in ob.animation_data.action.fcurves:\n  if fc.data_path in ('location','rotation_euler'):\n   for kp in list(fc.keyframe_points):\n    if kp.co.x<180:fc.keyframe_points.remove(kp,fast=True)\n for ff in sorted(set(list(np.arange(1.,180.,.25))+[gr,rel])):\n  scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n  if ff<gr:ob.location=orig[i]\n  elif ff<=rel:ob.location=wp.matrix_world@Vector((0,0,.070))\n  else:ob.location=stack+Vector((0,0,.025+.05*i))\n  ob.rotation_euler=(0,0,-.28);keys(ob,ff,('location','rotation_euler'))\n# Lift the tail's attachment by less than a millimetre during its curl, without\n# changing trunk path, tail dimensions or frame-one pose.\nrawloc=[]\nfor ff in np.arange(160.,177.,.5):\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n loc=tail.location.copy();loc+=body.matrix_world.inverted().to_3x3()@Vector((0,0,.0012*sm((ff-164)/4)*(1-sm((ff-172)/4))));rawloc.append((ff,loc))\nfor ff,loc in rawloc:tail.location=loc;keys(tail,ff,('location',))\ncol,below=audit_motion();print('Remaining frames',col)\nscene.frame_set(1)\n\n# Small anticipatory tool-height envelopes clear the finished stack during\n# the next approach and the original wrist attention turn.\narmfix=[]\nfor ff in np.arange(94.,194.001,.25):\n bump=.024*sm((ff-94)/4)*(1-sm((ff-101)/3))+.018*sm((ff-181)/4)*(1-sm((ff-190)/4))\n if bump<=0:continue\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n armfix.append((ff,wp.matrix_world.translation+Vector((0,0,bump)),wp.matrix_world.to_quaternion(),palm.rotation_euler.copy(),[o.location.copy() for o in fingers]))\nprev={}\nfor ff,target,rot,pr,fl in armfix:\n scene.frame_set(int(ff),subframe=ff%1);pose_arm(target)\n bpy.context.view_layer.update();wp.rotation_euler=(elbow.matrix_world.to_quaternion().inverted()@rot).to_euler('XYZ',prev.get('w',wp.rotation_euler));prev['w']=wp.rotation_euler.copy();palm.rotation_euler=pr\n for ob,loc in zip(fingers,fl):ob.location=loc\n for ob in arm_parts:keys(ob,ff,('location','rotation_euler'))\n# Resolve the inherited 1.7mm toe embed in the exact same standing footprint.\n# Only joint angles change; both bone lengths remain immutable.\nfix=[]\nfor ff in np.arange(1.,5.,.5):\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update();Mi=body.matrix_world.inverted()\n for lab,a,b,front,side in legs:\n  if not front:continue\n  H=a.matrix_basis@Vector((-.023,0,0));K=a.matrix_basis@Vector((.023,0,0));Q=b.matrix_basis@Vector((.018,0,0));l1=(K-H).length;l2=(Q-K).length\n  Q+=Mi.to_3x3()@Vector((0,0,.0019*(1-sm((ff-1)/4))))\n  d=Q-H;r=d.length;ax=d.normalized();pole=K-(H+Q)*.5;pole-=ax*pole.dot(ax);pole.normalize();along=(l1*l1-l2*l2+r*r)/(2*r);K=H+ax*along+pole*math.sqrt(max(0,l1*l1-along*along));fix.append((ff,a,b,H,K,Q))\nfor ff,a,b,H,K,Q in fix:\n for ob,p,q in [(a,H,K),(b,K,Q)]:\n  ob.location=(p+q)*.5;ob.rotation_euler=(q-p).to_track_quat('X','Z').to_euler();keys(ob,ff,('location','rotation_euler'))\ncol,below=audit_motion()\nscene.frame_set(1)\n\nfor ob in arm_parts:\n for fc in ob.animation_data.action.fcurves:\n  if fc.data_path in ('location','rotation_euler'):\n   for kp in list(fc.keyframe_points):\n    f=kp.co.x\n    if (94<f<104 or 181<f<194) and abs(f*4-round(f*4))>1e-4:fc.keyframe_points.remove(kp,fast=True)\n   fc.update()\n# All visible rigid scales are constant across the full shot.\nscale_range={o.name:[] for lab,a,b,front,side in legs for o in (a,b)}\npc={}\nfor ft in range(1,241):\n scene.frame_set(ft);bpy.context.view_layer.update()\n for name in scale_range:scale_range[name].append(tuple(bpy.data.objects[name].scale))\n for ob in [body,head,tail,tailtip,*blocks,palm,wp,*fingers]:\n  for pot in [bpy.data.objects['SCN_left_pot'],bpy.data.objects['SCN_right_pot']]:\n   if tree(ob).overlap(tree(pot)):pc.setdefault((ob.name,pot.name),[]).append(ft)\nprint('Leg scale variation',max(np.ptp(np.array(v),axis=0).max() for v in scale_range.values()))\nprint('Solid pot audit',[(p,len(fs),min(fs),max(fs)) for p,fs in pc.items()])\ncol,below=audit_motion()\nscene.frame_set(1)"
    },
    "motion_ref": "media/ix_e1_mref.mp4",
    "video": "media/ix_e1_video.mp4"
   },
   {
    "label": "Edit 2",
    "short": "two-block tower",
    "instruction": "Instead of a 3 block tower, make it a two block tower before the gecko comes in and tips the top block.",
    "program": {
     "kind": "edit",
     "code": "from pathlib import Path\nfrom pathlib import Path\nfrom pathlib import Path\nfrom pathlib import Path\nfrom pathlib import Path\nimport pickle\nbase_source=Path('<run_dir>/base_accepted.py').read_text()\nbase_source=base_source.replace('stack=Vector((-.082,.646,0));orig=[o.location.copy() for o in blocks]','blocks=[blocks[2],blocks[0],blocks[1]]\\nstack=Vector((-.082,.646,0));orig=[o.location.copy() for o in blocks]')\nexec(compile(base_source,'accepted_scene.py','exec'))\n\ncache=pickle.loads(Path('<run_dir>/validated_baseline.pkl').read_bytes())\nfor name,curves in cache.items():\n ob=bpy.data.objects[name];ob.animation_data_clear();ob.animation_data_create();act=bpy.data.actions.new(name+'_two_block');ob.animation_data.action=act\n for path,idx,pts in curves:\n  fc=act.fcurves.new(path,index=idx);fc.keyframe_points.add(len(pts))\n  for kp,(co,hl,hr,interp,hlt,hrt) in zip(fc.keyframe_points,pts):\n   kp.co=co;kp.interpolation=interp;kp.handle_left_type=hlt;kp.handle_right_type=hrt;kp.handle_left=hl;kp.handle_right=hr\n  fc.update()\nfor lab,a,b,front,side in legs:\n a.scale=(.038620/.046 if not front else .036882/.046,1,1)\n b.scale=(.025642/.036 if not front else .035018/.036,1,1)\nratio=239/167\narm_parts=[yaw,upper,elbow,wp,palm,*fingers]\nfrom mathutils.bvhtree import BVHTree\ndef tree(o):return BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[list(p.vertices) for p in o.data.polygons])\ndef audit_motion():\n col={};below={}\n for step in range(479):\n  ft=1+step*.5;scene.frame_set(int(ft),subframe=ft%1);bpy.context.view_layer.update()\n  gs=[body,head,tail,tailtip,eyes]+[o for lab,a,b,front,side in legs for o in (a,b)]\n  os=gs+blocks+[palm,wp,*fingers];ts={o.name:tree(o) for o in os}\n  pairs=[(a,b) for i,a in enumerate(blocks) for b in blocks[i+1:]]+[(a,b) for a in blocks+gs for b in [palm,wp,*fingers]]+[(a,b) for a in gs for b in blocks]+[(o,bb) for lab,a,b,front,side in legs for o in (a,b) for bb in (body,head)]\n  for a,b in pairs:\n   if ts[a.name].overlap(ts[b.name]):col.setdefault((a.name,b.name),[]).append(ft)\n  for o in gs+blocks+fingers:\n   z=min((o.matrix_world@v.co).z for v in o.data.vertices)\n   if z<-.0001:below.setdefault(o.name,[]).append((ft,z))\n print('Collisions',[(p,len(fs),min(fs),max(fs)) for p,fs in col.items()])\n print('Below table',[(p,len(fs),min(z for f,z in fs),fs[:2]) for p,fs in below.items()])\n return col,below\n# Only altered placements: red is parked beside the tower; blue sits on yellow.\npark=Vector((-.190,.580,.025))\nred_delta=park-(stack+Vector((0,0,.075)))\nrows=[]\nfor ff in np.arange(1.,240.001,.25):\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n rows.append((ff,wp.matrix_world.translation.copy(),wp.matrix_world.to_quaternion(),palm.rotation_euler.copy(),[o.location.copy() for o in fingers],[(o.location.copy(),o.rotation_euler.copy()) for o in blocks],gecko.location.copy(),gecko.rotation_euler.copy()))\nprev={}\nfor ff,target,rot,pr,fl,bl,gp,gr in rows:\n oldf=1+(ff-1)/ratio\n w=sm((oldf-49)/10)*(1-sm((oldf-68)/3))\n v=sm((oldf-81)/5)*(1-sm((oldf-95)/6))\n if w>0 or v>0:\n  scene.frame_set(int(ff),subframe=ff%1)\n  pose_arm(target+red_delta*w+Vector((0,0,-.05*v)))\n  bpy.context.view_layer.update()\n  wp.rotation_euler=(elbow.matrix_world.to_quaternion().inverted()@rot).to_euler('XYZ',prev.get('w',wp.rotation_euler));prev['w']=wp.rotation_euler.copy();palm.rotation_euler=pr\n  for ob,loc in zip(fingers,fl):ob.location=loc\n  for ob in arm_parts:keys(ob,ff,('location','rotation_euler'))\n# Bake changed props to the exact gripper, retaining the original grasp events.\nfor i in [1,2]:\n ob=blocks[i];ob.animation_data_clear()\n for ff,target,rot,pr,fl,bl,gp,gr in rows:\n  oldf=1+(ff-1)/ratio;scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n  loc,rr=bl[i];ob.rotation_euler=rr\n  if oldf<jobs[i]['g']:ob.location=orig[i]\n  elif oldf<=jobs[i]['rel']:ob.location=wp.matrix_world@Vector((0,0,.070))\n  elif i==1:ob.location=park\n  else:\n   ob.location=loc-Vector((0,0,.05));bpy.context.view_layer.update()\n   low=min((ob.matrix_world@x.co).z for x in ob.data.vertices)\n   ob.location.z+=max(0,-low)\n  keys(ob,ff,('location','rotation_euler'))\n# Shallower climb to the now 10cm tower. This is a rigid posture change,\n# not any scaling of the animal or its legs.\nfor ff,target,rot,pr,fl,bl,gp,gr in rows:\n w=sm((ff-161)/23)*(1-sm((ff-190)/10))\n if w<=0:continue\n gecko.location=gp+Vector((.018*w,0,-.022*w));gecko.rotation_euler=gr;gecko.rotation_euler.y+=.45*w\n keys(gecko,ff,('location','rotation_euler'))\n# Dense, smooth keys and no obsolete arm samples in the changed intervals.\nfor ob in arm_parts+[gecko]:\n for fc in ob.animation_data.action.fcurves:\n  if fc.data_path not in ('location','rotation_euler'):continue\n  for kp in list(fc.keyframe_points):\n   ff=kp.co.x;oldf=1+(ff-1)/ratio\n   changed=(49<oldf<73 or 81<oldf<101) if ob in arm_parts else (161<ff<204)\n   if changed and abs(ff*4-round(ff*4))>1e-4:fc.keyframe_points.remove(kp,fast=True)\n  fc.update()\nfor ob in arm_parts+blocks+[gecko]:\n for fc in ob.animation_data.action.fcurves:\n  for kp in fc.keyframe_points:\n   kp.interpolation='BEZIER';kp.handle_left_type='AUTO_CLAMPED';kp.handle_right_type='AUTO_CLAMPED'\n  fc.update()\ncol,below=audit_motion();print('Details',col)\nscene.frame_set(1)\n# Surface constrained rigid two-link limb adjustment, only during the lower climb.\nleg_samples=[]\nfor ff in np.arange(161.,201.001,.25):\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update();M=body.matrix_world.copy();Mi=M.inverted()\n w=sm((ff-161)/15)*(1-sm((ff-190)/10))\n for lab,a,b,front,side in legs:\n  H=a.matrix_basis@Vector((-.023,0,0));K=a.matrix_basis@Vector((.023,0,0));Q=b.matrix_basis@Vector((.018,0,0));q=M@Q\n  zmin=min((b.matrix_world@v.co).z for v in b.data.vertices)\n  q.z+=max(0,.00015-zmin)\n  if front:q.y-=side*.008*w\n  if (q-M@Q).length<1e-7:continue\n  Q=Mi@q;l1=(K-H).length;l2=(b.matrix_basis@Vector((.018,0,0))-K).length\n  ax=(Q-H).normalized();dist=min((Q-H).length,(l1+l2)*.9999);Q=H+ax*dist\n  pole=K-(H+Q)*.5;pole.y+=side*.012*w if front else 0;pole-=ax*pole.dot(ax);pole.normalize();al=(l1*l1-l2*l2+dist*dist)/(2*dist);k=H+ax*al+pole*math.sqrt(max(0,l1*l1-al*al))\n  leg_samples.append((ff,a,b,H,k,Q))\nprev={}\nfor ff,a,b,H,K,Q in leg_samples:\n for ob,p,q in [(a,H,K),(b,K,Q)]:\n  ob.location=(p+q)*.5;ob.rotation_euler=(q-p).to_track_quat('X','Z').to_euler('XYZ',prev.get(ob.name,ob.rotation_euler));prev[ob.name]=ob.rotation_euler.copy();keys(ob,ff,('location','rotation_euler'))\ncol,below=audit_motion();print('Final detail',col)\nscene.frame_set(1)\nfix=[]\nfor ff in np.arange(168.,175.001,.25):\n scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n loc=tail.location.copy()+body.matrix_world.inverted().to_3x3()@Vector((0,0,.0004*sm((ff-168)/2)*(1-sm((ff-172)/3))))\n fix.append((ff,loc))\nfor ff,loc in fix:tail.location=loc;keys(tail,ff,('location',))\ncol,below=audit_motion();print('Final',col)\nscene.frame_set(1)\nfix=[]\nfor ff in np.arange(189.,198.001,.25):\n scene.frame_set(int(ff),subframe=ff%1)\n w=sm((ff-189)/3)*(1-sm((ff-195)/3))\n for lab,a,b,front,side in legs:\n  if lab=='LF':\n   for ob in (a,b):fix.append((ff,ob,ob.location+Vector((0,.002*w,0))))\nfor ff,ob,loc in fix:ob.location=loc;keys(ob,ff,('location',))\n# More densely audit the changed interaction; no scaling channels are edited.\ncol,below=audit_motion();print('Resolved',col)\nscene.frame_set(1)\n\n# Quarter-frame collision validation and invariant limb-size checks.\nquarter_code=Path('<run_dir>/two_block_init.py').read_text()\nquarter_code=quarter_code[quarter_code.index('def audit_motion():'):].replace('def audit_motion():','def audit_quarters():').replace('range(479)','range(957)').replace('step*.5','step*.25')\nexec(quarter_code)\ncc,bb=audit_quarters()\nscales={a.name:[] for lab,a,b,front,side in legs for a in (a,b)}\nfor ft in range(1,241):\n scene.frame_set(ft)\n for n in scales:scales[n].append(tuple(bpy.data.objects[n].scale))\nprint('Max leg dimension variation:',max(np.ptp(v,axis=0).max() for v in scales.values()))\nfor ff in [150,181,183,185,195,240]:\n scene.frame_set(ff);bpy.context.view_layer.update()\n print('Tower/block centers',ff,[(ob.name,tuple(round(v,4) for v in ob.location)) for ob in blocks])\nscene.frame_set(1)"
    },
    "motion_ref": "media/ix_e2_mref.mp4",
    "video": "media/ix_e2_video.mp4"
   },
   {
    "label": "Edit 3",
    "short": "arm picks up the gecko",
    "instruction": "Instead of tipping the top block, the gecko climbs the tower, lies on top, gets picked up by the gripper, then when its body is in the gripper, it flails its legs.",
    "program": {
     "kind": "edit",
     "code": "from pathlib import Path\nfrom pathlib import Path\nimport contextlib,io\nwith contextlib.redirect_stdout(io.StringIO()):\n# >>> run the previous version's program (unchanged) <<<\n# Change only the ending. All pre-contact samples and the scene remain the accepted ones.\nfrom mathutils import Euler\nCUT=178.0\nscene.frame_set(178);bpy.context.view_layer.update()\ngparts=[gecko,body,head,tail,tailtip]+[o for _,a,b,_,_ in legs for o in (a,b)]\nchanged=gparts+arm_parts\ninitial={o.name:(o.location.copy(),o.rotation_euler.copy(),o.scale.copy()) for o in changed}\nP0=gecko.location.copy();R0=gecko.rotation_euler.copy();W0=wp.matrix_world.translation.copy()\nlegstart={}\nfor lab,a,b,front,side in legs:\n H=a.matrix_basis@Vector((-.023,0,0));K=a.matrix_basis@Vector((.023,0,0));Q=b.matrix_basis@Vector((.018,0,0))\n legstart[lab]=(H,K,Q,body.matrix_world@Q,(K-H).length,(Q-K).length)\nblockhold=[(o.location.copy(),o.rotation_euler.copy()) for o in blocks]\n# Remove only the replaced phase's channels, preserving the accepted curves up to CUT.\nfor o in changed+blocks:\n for fc in o.animation_data.action.fcurves:\n  for kp in list(fc.keyframe_points)[::-1]:\n   if kp.co.x>CUT+.00001:fc.keyframe_points.remove(kp,fast=True)\n  fc.update()\n\ndef mj(x):\n x=max(0.,min(1.,float(x)));return x*x*x*(10+x*(-15+6*x))\n# Shape-preserving continuous path; the climb does not stop at intermediate waypoints.\nfrom scipy.interpolate import PchipInterpolator\ncx=PchipInterpolator([178,183,188,194,198],[P0.x,.003,-.025,-.072,-.082])\ncz=PchipInterpolator([178,183,188,194,198,204],[P0.z,.091,.128,.12169,.121,.121])\ncp=PchipInterpolator([178,183,188,194,198,204],[R0.y,-.65,-.43,-.10,0.,0.])\nprevious={}\ndef fixed_segment(ob,p,q):\n ob.location=(p+q)*.5\n ob.rotation_euler=(q-p).to_track_quat('X','Z').to_euler('XYZ',previous.get(ob.name,ob.rotation_euler))\n previous[ob.name]=ob.rotation_euler.copy()\n\ndef rigid_ik(H,Q,l1,l2,pole):\n d=Q-H;D=min(max(d.length,.0001),.99999*(l1+l2));u=d.normalized();Q=H+u*D\n a=(l1*l1-l2*l2+D*D)/(2*D);v=Vector(pole);v-=u*v.dot(u);v.normalize()\n return H+u*a+v*math.sqrt(max(0,l1*l1-a*a)),Q\n\nfor ff in np.arange(178.,240.001,.25):\n scene.frame_set(int(ff),subframe=ff%1)\n for o in changed:\n  o.location,o.rotation_euler,o.scale=initial[o.name]\n for o,(p,r) in zip(blocks,blockhold):\n  o.location=p;o.rotation_euler=r;keys(o,ff,('location','rotation_euler'))\n lift=mj((ff-216)/16)\n carry=Vector((-.070*lift,0,.075*lift))\n p=Vector((float(cx(min(ff,198))),P0.y+(.646-P0.y)*mj((ff-178)/16),float(cz(min(ff,204)))))+carry\n pitch=float(cp(min(ff,204)))\n gecko.location=p;gecko.rotation_euler=(0,pitch,R0.z)\n settle=mj((ff-178)/20)\n body.rotation_euler=(0,0,initial[body.name][1].z*(1-settle))\n head.rotation_euler=(0,initial[head.name][1].y*(1-settle)+.12*mj((ff-198)/6),0)\n tail.rotation_euler=(0,initial[tail.name][1].y*(1-mj((ff-182)/16)),.025*math.sin((ff-178)*.25)*settle+initial[tail.name][1].z*(1-settle))\n tailtip.rotation_euler.z=initial[tailtip.name][1].z*(1-settle)+.045*math.sin((ff-178)*.25-.8)*settle\n for o in [gecko,body,head,tail,tailtip]:keys(o,ff,('location','rotation_euler'))\n bpy.context.view_layer.update();M=body.matrix_world.copy();Mi=M.inverted()\n for idx,(lab,a,b,front,side) in enumerate(legs):\n  H0,K0,Q0,F0,l1,l2=legstart[lab]\n  H=H0.lerp(Vector((.044 if front else -.036,side*(.021 if front else .0215),-.005 if front else -.003)),settle)\n  fl=mj((ff-219)/5)\n  phase=(ff-219)*2*math.pi/10+idx*1.7\n  el1=.18+fl*.68*math.sin(phase)\n  el2=.75+fl*.72*math.sin(phase+1.2)\n  az1=side*(1.46 if front else 1.88)\n  az2=side*((1.18 if front else 1.9)+fl*.18*math.sin(phase+.7))\n  def direction(az,el):return Vector((math.cos(el)*math.cos(az),math.cos(el)*math.sin(az),-math.sin(el)))\n  Kr=H+direction(az1,el1)*l1;Qr=Kr+direction(az2,el2)*l2\n  # Forefeet initially brace the tower; hind feet follow later. Once prone the belly is the support.\n  trans=mj((ff-(190 if front else 180))/(4 if front else 16))\n  anchor=F0.copy()\n  if front:\n   anchor.z=F0.z+(.110-F0.z)*mj((ff-178)/3)\n   ap=Vector((-.065 if side>0 else -.099,.646-side*.031,.110))\n   anchor.x=F0.x+(ap.x-F0.x)*mj((ff-181)/5)\n   anchor.y=F0.y+(ap.y-F0.y)*mj((ff-181)/5)\n  desired=anchor.lerp(M@Qr,trans)\n  pole=(K0-H0).normalized().lerp((Kr-H).normalized(),mj((ff-178)/20))\n  K,Q=rigid_ik(H,Mi@desired,l1,l2,pole)\n  if ff>=198:K,Q=Kr,Qr\n  fixed_segment(a,H,K);fixed_segment(b,K,Q)\n  keys(a,ff,('location','rotation_euler'));keys(b,ff,('location','rotation_euler'))\n # Approach from above, aligned across the torso. Closing occurs only after prone rest.\n approach=mj((ff-198)/12)\n grasp=Vector((-.082,.646,.206))\n park=W0.lerp(Vector((-.210,.730,.290)),mj((ff-178)/10))\n target=park.lerp(Vector((-.082,.646,.265)),mj((ff-198)/6))\n target=target.lerp(grasp,mj((ff-204)/8))+carry\n spread=.034+(.060-.034)*mj((ff-190)/8)-.01995*mj((ff-210)/6)\n pose_arm(target,math.pi,spread)\n palm.rotation_euler.z=initial[palm.name][1].z+(yaw.rotation_euler.z+math.pi/2-initial[palm.name][1].z)*mj((ff-190)/8)\n for o in arm_parts:keys(o,ff,('location','rotation_euler'))\nfor o in changed+blocks:\n for fc in o.animation_data.action.fcurves:\n  for k in fc.keyframe_points:\n   if k.co.x>=178:\n    k.interpolation='BEZIER';k.handle_left_type='AUTO_CLAMPED';k.handle_right_type='AUTO_CLAMPED'\n  fc.update()\n# Validate the edited interval before the global retime.\ndef audit_edit():\n col={};below={}\n for ff in np.arange(178,240.01,.25):\n  scene.frame_set(int(ff),subframe=ff%1);bpy.context.view_layer.update()\n  gs=[body,head,tail,tailtip,eyes]+[o for _,a,b,_,_ in legs for o in (a,b)]\n  obstacles=[palm,wp,*fingers,upper,elbow,base,bpy.data.objects[\"SCN_left_pot\"],bpy.data.objects[\"SCN_right_pot\"]]\n  obs=gs+blocks+obstacles;ts={o.name:tree(o) for o in obs}\n  pairs=[(a,b) for a in gs for b in blocks+obstacles]+[(o,b) for _,a,c,_,_ in legs for o in (a,c) for b in (body,head)]+[(a,b) for a in blocks for b in [palm,wp,*fingers]]\n  for a,b in pairs:\n   if ts[a.name].overlap(ts[b.name]):col.setdefault((a.name,b.name),[]).append(float(ff))\n  for o in gs:\n   z=min((o.matrix_world@v.co).z for v in o.data.vertices)\n   if z<-.0001:below.setdefault(o.name,[]).append((ff,z))\n print('EDIT collisions',[(p,len(v),min(v),max(v)) for p,v in col.items()]);print('EDIT table',[(p,len(v),min(z for f,z in v)) for p,v in below.items()])\n return col,below\nedit_col,edit_below=audit_edit()\n# One affine retime for ALL channels, preserving frame one exactly and ending at 288.\nTIME_SCALE=287/239\nfor act in bpy.data.actions:\n for fc in act.fcurves:\n  for k in fc.keyframe_points:\n   k.co.x=1+(k.co.x-1)*TIME_SCALE;k.handle_left.x=1+(k.handle_left.x-1)*TIME_SCALE;k.handle_right.x=1+(k.handle_right.x-1)*TIME_SCALE\n  fc.update()\nscene.frame_set(1)\nprint('Retime',TIME_SCALE,'objects',len(bpy.data.objects))"
    },
    "motion_ref": "media/ix_e3_mref.mp4",
    "video": "media/ix_e3_video.mp4"
   }
  ]
 }
};
