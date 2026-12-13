import SwiftUI

@main
struct DeliriumBrowserApp: App {
    var body: some Scene {
        WindowGroup {
            BrowserHomeView()
                .preferredColorScheme(.dark)
        }
    }
}
