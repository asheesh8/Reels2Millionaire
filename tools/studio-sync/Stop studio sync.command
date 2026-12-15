#!/bin/bash
launchctl bootout "gui/$(id -u)" "$HOME/Library/LaunchAgents/dev.facelessstudio.sync.plist" && echo "Studio sync stopped."
