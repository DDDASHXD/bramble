Add a "seperate audio" feature to video clips with audio. This should extract the audio
to a new track below the clip, with only the audio. It should also add the audio to the
media browser. The button should both be in the properties panel, aswell as the "clip"
menubar menu and the context menu on the clip. You should also be able to select a video
and an audio clip in the timeline, right click, and select "merge audio and video" or
something similar.

Shapes and drawings should have the same alignment properties as video clips.

Please add full support for markers. You should be able to place markers, color code
them (right click the marker) and name them (also context menu). Clips should snap to
the markers, and so should the playhead when manually moving it around.

Please add a button to the left of the player controls for placing a marker, and to the
right of the controls, a toggle for the playback looping option. Also add a keyboard
shortcut for playback looping.

Please fix the history functionality. Right now, moving a clip, scaling it down a bit,
moving it again a bit and then clicking undo puts it back to the absolutely original
position, and doesn't remember each step in the edit. Full undo/redo history.

Please add keyframe support. You should be able to click a keyframe toggle on a track.
when keyframe mode is enabled, a button to the right of all the inputs in the properties
panel should appear which creates a keypoint for that value. When changing the value
somewhere else in the clip, it should move smoothly between those two keyframes. You
should be able to change the easing with a list of different easings. Like linear, ease,
ease in and so on. Eventually i want to be able to create custom eases, but for now just
a (shadcn) select for what type of easing. You should be able to shift click multiple
keyframes, and changes to easing should only apply between those points. It should work
very much like it does in premiere pro, if you're familliar with how keyframes work
there. If it's possible to add the springy easings from framer motion that would be
awesome.

Moving the playhead while playing the video is very buggy, and it keeps flashing between
the place you're dragging and the place it's in in the video. It should move to the
point dragged, and play from there.

Please add multiple tabs to the media browser pane, like there is in the player pane.
There should be two tabs: "Media" and "Transitions". Transitions should have a small
library of different transitions, which you can apply between two clips. I don't know
how it should work between two clips in two different tracks, or anything like that, but
i just want it to work how it does in many other video editors. There should also be
something called "Auto Transition", which when you overlap two different clips in the
same track it automatically transitions over that amount. I have a screenshot of an old
version of premiere pro, which shows how it looks with the audio, where it shows the
curve. It should do this with both audio and video, and video clips it should do it with
the video itself _and_ the audio within the clip if not seperated. Auto transition
should be able to be turned off in the app menu somewhere.

Add a grouping feature. You should be able to select multiple clips in the timeline,
right click, and check "Group". When one clip is then moved, it should move all other
clips in the group aswell. You should then be able to ungroup every or some clips from
the group. When grouped, you should still be able to move the clips to different tracks
individually, but moving the clip left or right it should move all others in the group.

More themes to add:

- catppuccin
