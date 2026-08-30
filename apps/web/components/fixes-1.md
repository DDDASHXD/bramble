The timeline is very clunky. You can't see where you're dropping a clip. Moving the clip
should literally be moving the clip. Also, dragging a video from the media browser to
the timeline should show where the clip will be placed. Right now when dragging media
from the browser to the timeline just places it in the top video layer. Also snapping
should work. When moving clips it should snap to the ends and starts of other clips.

The export should open an overlay with export settings, instead of just being "export as
mp4". Quick export should have a submenu, with just the simple mp4 and frame export.

There should be a project settings menu. This should be able to change resolution, size,
fps, so on and so fourth with regular project settings you'd expect to see in a video
editing tool.

When you open the tool, it should have a new project state. The normal ui should still
be in the background, but there should be a "new project" overlay. This should allow you
to select a name, project settings from before and so on. You should be able to drag and
drop a clip onto this new project menu. The user should then be asked if they want to
match project settings to the clip (resolution, fps, aspect ratio etc...).

The properties panel should use pcui's (https://api.playcanvas.com/pcui/) numeric input,
inputs, and buttons. It should use pcui's color picker for e.g. text size. This should
actually apply everwhere (almost) with inputs (not icon buttons). This includes the new
project menu and the project settings menu. Properties should be grouped using pcui's
"panel" collapsible component.

The projects should autosave to disc. When reloading the recent project should still be
loaded. New project in the app menu should open the new project overlay. You should be
able to save projects, and open them again. If possible a proprietary .bramble

Please rename the app. It's now called "Bramble". There should be a new "help" app menu
item, with an "about" menu item, which opens an overlay with just the name, very short
description and version numbers.

The media browser should not have a dedicated dropzone. Instead, the whole thing should
get a border and an absolute overlay that says something like drop file. So the entire
thing becomes a dropzone. The timeline should also support dropping from fs, where it
automatically adds the clip to the media browser aswell as places it roughly where it
was dropped. The clips / images in the media browser are right now just showing a
generic icon as the preview. It should actually have the first frame of the clip / image
as the preview. The timeline should also have a small preview of each clip on the item.

When clicking escape, it should automatically deselct the selected clip in the timeline.
Pressing space should begin the playhead from where it's at, if the playhead is at the
end of all clips, it should start from the beginning. Arrow keys should skip 10s back or
forwards, shift + arrow keys should skip 5s, and , should go back one frame and . should
go forwards one frame.
