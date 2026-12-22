import QtQuick 2.15
import QtQuick.Controls 2.15
import SddmComponents 2.0

// Minimal SAMYAK OS greeter theme. VM-tested in the G3 checklist before release.
Rectangle {
    id: root
    width: 1920
    height: 1080
    color: "#070b16"

    Image {
        anchors.fill: parent
        source: "background.svg"
        fillMode: Image.PreserveAspectCrop
        opacity: 0.95
    }

    Rectangle {
        anchors.centerIn: parent
        width: 440
        height: 430
        radius: 24
        color: "#e60d1426"
        border.color: "#243354"
        border.width: 1

        Column {
            anchors.centerIn: parent
            width: 350
            spacing: 14

            Image {
                source: "logo.svg"
                width: 88
                height: 88
                anchors.horizontalCenter: parent.horizontalCenter
            }
            Text {
                text: "SAMYAK OS"
                color: "#e8eefb"
                font.pixelSize: 26
                font.bold: true
                anchors.horizontalCenter: parent.horizontalCenter
            }
            Text {
                text: "by CLECKO"
                color: "#93a4c4"
                font.pixelSize: 14
                anchors.horizontalCenter: parent.horizontalCenter
            }
            Text {
                text: userModel.lastUser
                color: "#c7d0ff"
                font.pixelSize: 16
                anchors.horizontalCenter: parent.horizontalCenter
            }
            TextField {
                id: password
                width: parent.width
                echoMode: TextInput.Password
                placeholderText: "Password"
                onAccepted: sddm.login(userModel.lastUser, password.text, sessionModel.lastIndex)
            }
            Button {
                text: "Log in"
                width: parent.width
                onClicked: sddm.login(userModel.lastUser, password.text, sessionModel.lastIndex)
            }
            Text {
                id: message
                color: "#ff6b81"
                font.pixelSize: 13
                text: ""
                anchors.horizontalCenter: parent.horizontalCenter
            }
        }
    }

    Connections {
        target: sddm
        function onLoginFailed() {
            message.text = "Login failed. Try again."
            password.text = ""
        }
        function onLoginSucceeded() {
            message.text = ""
        }
    }
}
