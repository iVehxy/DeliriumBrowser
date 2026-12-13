import SwiftUI
import UIKit
import WebKit

struct SavedPage: Identifiable, Codable, Hashable {
    var id = UUID()
    var title: String
    var url: String
}

final class BrowserTab: Identifiable {
    let id = UUID()
    let webView: WKWebView
    var title = "New Tab"

    init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: config)
        webView.allowsBackForwardNavigationGestures = true
        if #available(iOS 16.4, *) { webView.isInspectable = true }
    }
}

@MainActor
final class BrowserModel: ObservableObject {
    @Published var tabs: [BrowserTab] = []
    @Published var selectedID: UUID?
    @Published var revision = 0
    @Published var bookmarks: [SavedPage] = []
    @Published var history: [SavedPage] = []
    @Published var searchEngine = "Google"

    private let bookmarksKey = "delirium.ios.bookmarks"
    private let historyKey = "delirium.ios.history"
    private let engineKey = "delirium.ios.searchEngine"

    init() {
        bookmarks = Self.load([SavedPage].self, key: bookmarksKey) ?? []
        history = Self.load([SavedPage].self, key: historyKey) ?? []
        searchEngine = UserDefaults.standard.string(forKey: engineKey) ?? "Google"
        newTab()
    }

    var activeTab: BrowserTab? {
        tabs.first { $0.id == selectedID }
    }

    var activeURL: URL? { activeTab?.webView.url }

    func newTab() {
        let tab = BrowserTab()
        tabs.append(tab)
        selectedID = tab.id
        revision += 1
    }

    func select(_ tab: BrowserTab) {
        selectedID = tab.id
        revision += 1
    }

    func close(_ tab: BrowserTab) {
        if tabs.count == 1 {
            tab.webView.stopLoading()
            tab.webView.load(URLRequest(url: URL(string: "about:blank")!))
            tab.title = "New Tab"
            revision += 1
            return
        }
        let wasSelected = selectedID == tab.id
        tabs.removeAll { $0.id == tab.id }
        if wasSelected { selectedID = tabs.last?.id }
        revision += 1
    }

    func navigate(_ text: String) {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty, let tab = activeTab else { return }

        let target: URL
        if value.range(of: #"^[a-zA-Z][a-zA-Z0-9+.-]*://"#, options: .regularExpression) != nil,
           let url = URL(string: value) {
            target = url
        } else if value.contains("."),
                  !value.contains(" "),
                  let url = URL(string: "https://" + value) {
            target = url
        } else {
            let encoded = value.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? value
            let base: String
            switch searchEngine {
            case "Bing": base = "https://www.bing.com/search?q="
            case "DuckDuckGo": base = "https://duckduckgo.com/?q="
            default: base = "https://www.google.com/search?q="
            }
            target = URL(string: base + encoded)!
        }
        tab.webView.load(URLRequest(url: target))
        revision += 1
    }

    func goBack() { activeTab?.webView.goBack() }
    func goForward() { activeTab?.webView.goForward() }
    func reload() { activeTab?.webView.reload() }

    func addBookmark() {
        guard let tab = activeTab, let url = tab.webView.url,
              ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { return }
        let item = SavedPage(title: tab.webView.title ?? url.host ?? url.absoluteString,
                             url: url.absoluteString)
        if !bookmarks.contains(where: { $0.url == item.url }) {
            bookmarks.insert(item, at: 0)
            save(bookmarks, key: bookmarksKey)
        }
    }

    func open(_ item: SavedPage) {
        navigate(item.url)
    }

    func clearHistory() {
        history = []
        save(history, key: historyKey)
    }

    func setSearchEngine(_ value: String) {
        searchEngine = value
        UserDefaults.standard.set(value, forKey: engineKey)
    }

    func pageDidFinish(tabID: UUID) {
        guard let tab = tabs.first(where: { $0.id == tabID }) else { return }
        tab.title = tab.webView.title ?? tab.webView.url?.host ?? "Website"
        if let url = tab.webView.url,
           ["http", "https"].contains(url.scheme?.lowercased() ?? "") {
            let item = SavedPage(title: tab.title, url: url.absoluteString)
            if history.first?.url != item.url {
                history.insert(item, at: 0)
                history = Array(history.prefix(300))
                save(history, key: historyKey)
            }
        }
        revision += 1
    }

    private func save<T: Encodable>(_ value: T, key: String) {
        if let data = try? JSONEncoder().encode(value) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }

    private static func load<T: Decodable>(_ type: T.Type, key: String) -> T? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}

struct BrowserWebView: UIViewRepresentable {
    let tab: BrowserTab
    let model: BrowserModel

    func makeCoordinator() -> Coordinator {
        Coordinator(tabID: tab.id, model: model)
    }

    func makeUIView(context: Context) -> WKWebView {
        tab.webView.navigationDelegate = context.coordinator
        return tab.webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        let tabID: UUID
        weak var model: BrowserModel?

        init(tabID: UUID, model: BrowserModel) {
            self.tabID = tabID
            self.model = model
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            Task { @MainActor in model?.pageDidFinish(tabID: tabID) }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            Task { @MainActor in model?.revision += 1 }
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            Task { @MainActor in model?.revision += 1 }
        }
    }
}

struct BrowserHomeView: View {
    @StateObject private var model = BrowserModel()
    @State private var address = ""
    @State private var showingLibrary = false
    @State private var libraryMode = "Bookmarks"
    @State private var showingSettings = false

    private let purple = Color(red: 0.68, green: 0.18, blue: 0.96)
    private let pink = Color(red: 1.0, green: 0.16, blue: 0.39)

    private var isHome: Bool {
        guard let url = model.activeURL else { return true }
        return url.absoluteString == "about:blank"
    }

    var body: some View {
        ZStack {
            Color(red: 0.025, green: 0.012, blue: 0.045).ignoresSafeArea()

            VStack(spacing: 0) {
                header
                tabStrip
                addressBar

                if isHome {
                    homePage
                } else if let tab = model.activeTab {
                    BrowserWebView(tab: tab, model: model)
                        .id(tab.id)
                        .background(.white)
                }

                bottomBar
            }
        }
        .tint(Color(red: 0.85, green: 0.48, blue: 1))
        .onReceive(model.$revision) { _ in
            if let url = model.activeURL, url.absoluteString != "about:blank" {
                address = url.absoluteString
            } else {
                address = ""
            }
        }
        .sheet(isPresented: $showingLibrary) { librarySheet }
        .sheet(isPresented: $showingSettings) { settingsSheet }
    }

    private var header: some View {
        HStack(spacing: 9) {
            Text("♛")
                .font(.system(size: 27, weight: .black))
                .foregroundStyle(purple)
                .shadow(color: purple, radius: 10)
            VStack(alignment: .leading, spacing: 1) {
                Text("DELIRIUM")
                    .font(.system(size: 13, weight: .black, design: .rounded))
                    .tracking(2)
                Text("YOUR WORLD. YOUR WEB.")
                    .font(.system(size: 8, weight: .bold))
                    .tracking(1.5)
                    .foregroundStyle(.white.opacity(0.55))
            }
            Spacer()
            Button { showingSettings = true } label: {
                Image(systemName: "slider.horizontal.3")
                    .font(.system(size: 17, weight: .semibold))
                    .padding(10)
                    .background(.white.opacity(0.07), in: Circle())
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 12)
    }

    private var tabStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(model.tabs) { tab in
                    Button { model.select(tab) } label: {
                        HStack(spacing: 7) {
                            Image(systemName: "globe")
                                .foregroundStyle(purple)
                            Text(tab.title)
                                .lineLimit(1)
                                .frame(maxWidth: 105)
                            Button { model.close(tab) } label: {
                                Image(systemName: "xmark")
                                    .font(.system(size: 9, weight: .bold))
                            }
                        }
                        .font(.system(size: 11, weight: .semibold))
                        .padding(.horizontal, 11)
                        .padding(.vertical, 10)
                        .background(model.selectedID == tab.id ? purple.opacity(0.28) : .white.opacity(0.06),
                                    in: RoundedRectangle(cornerRadius: 11))
                        .overlay(RoundedRectangle(cornerRadius: 11)
                            .stroke(model.selectedID == tab.id ? purple : .white.opacity(0.08), lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }

                Button { model.newTab() } label: {
                    Image(systemName: "plus")
                        .font(.system(size: 13, weight: .bold))
                        .frame(width: 36, height: 36)
                        .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 10))
                }
            }
            .padding(.horizontal, 14)
            .padding(.bottom, 10)
        }
    }

    private var addressBar: some View {
        HStack(spacing: 10) {
            Image(systemName: "lock.shield")
                .foregroundStyle(purple)
            TextField("Search or enter website", text: $address)
                .font(.system(size: 14))
                .keyboardType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.go)
                .onSubmit { model.navigate(address); dismissKeyboard() }
            Button {
                model.addBookmark()
            } label: {
                Image(systemName: "star")
                    .foregroundStyle(.yellow)
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 46)
        .background(Color.white.opacity(0.075), in: Capsule())
        .overlay(Capsule().stroke(purple.opacity(0.7), lineWidth: 1))
        .shadow(color: purple.opacity(0.18), radius: 12)
        .padding(.horizontal, 14)
        .padding(.bottom, 10)
    }

    private var homePage: some View {
        ScrollView {
            VStack(spacing: 20) {
                Spacer(minLength: 25)
                ZStack {
                    Circle()
                        .fill(RadialGradient(colors: [purple.opacity(0.7), pink.opacity(0.16), .clear],
                                             center: .center, startRadius: 15, endRadius: 135))
                        .frame(width: 260, height: 230)
                    Text("♛")
                        .font(.system(size: 82, weight: .black))
                        .foregroundStyle(.white)
                        .shadow(color: purple, radius: 22)
                        .shadow(color: pink, radius: 35)
                }
                VStack(spacing: 8) {
                    Text("DELIRIUM")
                        .font(.system(size: 34, weight: .black, design: .rounded))
                        .tracking(-1)
                        .foregroundStyle(.white)
                    Text("B R O W S E   B E Y O N D   L I M I T S .")
                        .font(.system(size: 9, weight: .heavy))
                        .tracking(1)
                        .foregroundStyle(Color(red: 0.91, green: 0.73, blue: 1))
                }

                Text("YOUR WORLD. YOUR PEOPLE.")
                    .font(.system(size: 9, weight: .bold))
                    .tracking(2)
                    .foregroundStyle(.white.opacity(0.55))

                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 14) {
                    shortcut("YouTube", "play.rectangle.fill", "https://www.youtube.com")
                    shortcut("Google", "magnifyingglass", "https://www.google.com")
                    shortcut("Discord", "bubble.left.and.bubble.right.fill", "https://discord.com")
                    shortcut("GitHub", "chevron.left.forwardslash.chevron.right", "https://github.com")
                    shortcut("Reddit", "antenna.radiowaves.left.and.right", "https://www.reddit.com")
                    shortcut("X", "xmark", "https://x.com")
                }
                .padding(.horizontal, 22)

                HStack(spacing: 7) {
                    Circle().fill(Color.green).frame(width: 6, height: 6)
                    Text("FAST  •  SECURE  •  POWERFUL")
                        .font(.system(size: 9, weight: .bold))
                        .tracking(1.5)
                        .foregroundStyle(.white.opacity(0.55))
                }
                .padding(.top, 8)
                Spacer(minLength: 25)
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 8)
        }
    }

    private func shortcut(_ name: String, _ symbol: String, _ url: String) -> some View {
        Button { model.navigate(url) } label: {
            VStack(spacing: 8) {
                Image(systemName: symbol)
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 58, height: 54)
                    .background(LinearGradient(colors: [purple.opacity(0.42), pink.opacity(0.18)],
                                               startPoint: .topLeading, endPoint: .bottomTrailing),
                                in: RoundedRectangle(cornerRadius: 15))
                    .overlay(RoundedRectangle(cornerRadius: 15).stroke(purple.opacity(0.55), lineWidth: 1))
                Text(name)
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.85))
            }
        }
        .buttonStyle(.plain)
    }

    private var bottomBar: some View {
        HStack {
            navButton("chevron.left", enabled: model.activeTab?.webView.canGoBack ?? false) { model.goBack() }
            navButton("chevron.right", enabled: model.activeTab?.webView.canGoForward ?? false) { model.goForward() }
            navButton("house.fill") {
                if let tab = model.activeTab {
                    tab.webView.load(URLRequest(url: URL(string: "about:blank")!))
                    tab.title = "New Tab"
                    model.revision += 1
                }
            }
            Spacer()
            navButton("clock") { libraryMode = "History"; showingLibrary = true }
            navButton("star.fill") { libraryMode = "Bookmarks"; showingLibrary = true }
            navButton("arrow.clockwise") { model.reload() }
            navButton("square.on.square") { model.newTab() }
        }
        .padding(.horizontal, 18)
        .padding(.top, 11)
        .padding(.bottom, 8)
        .background(Color.black.opacity(0.45))
        .overlay(alignment: .top) { Rectangle().fill(purple.opacity(0.35)).frame(height: 1) }
    }

    private func navButton(_ symbol: String, enabled: Bool = true, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(enabled ? .white : .white.opacity(0.28))
                .frame(width: 34, height: 34)
        }
        .disabled(!enabled)
    }

    private var librarySheet: some View {
        NavigationStack {
            List {
                let items = libraryMode == "Bookmarks" ? model.bookmarks : model.history
                if items.isEmpty {
                    Text(libraryMode == "Bookmarks" ? "No bookmarks saved yet." : "Your browsing history is empty.")
                        .foregroundStyle(.secondary)
                }
                ForEach(items) { item in
                    Button {
                        model.open(item)
                        showingLibrary = false
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(item.title).font(.headline).foregroundStyle(.primary)
                            Text(item.url).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                        }
                    }
                }
                if libraryMode == "History" && !model.history.isEmpty {
                    Button("Clear History", role: .destructive) { model.clearHistory() }
                }
            }
            .navigationTitle(libraryMode)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { showingLibrary = false }
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private var settingsSheet: some View {
        NavigationStack {
            Form {
                Section("Search") {
                    Picker("Search engine", selection: Binding(
                        get: { model.searchEngine },
                        set: { model.setSearchEngine($0) }
                    )) {
                        Text("Google").tag("Google")
                        Text("Bing").tag("Bing")
                        Text("DuckDuckGo").tag("DuckDuckGo")
                    }
                }
                Section("About") {
                    LabeledContent("Browser", value: "DELIRIUM Browser")
                    LabeledContent("Version", value: "0.1.0 iOS Preview")
                    LabeledContent("Engine", value: "Apple WebKit")
                }
            }
            .navigationTitle("Settings")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { showingSettings = false }
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private func dismissKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder),
                                         to: nil, from: nil, for: nil)
    }
}
