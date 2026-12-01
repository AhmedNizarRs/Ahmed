// Low Tide for iPhone: a full-screen web view that loads the bundled index.html.
//
// This file declares the handful of Apple classes it uses by hand, so it can be
// compiled with a stock clang on Linux, without Xcode or Apple's SDK.

typedef _Bool BOOL;
#define YES ((BOOL)1)
#define NO ((BOOL)0)
#define nil ((id)0)
typedef long NSInteger;
typedef unsigned long NSUInteger;
typedef double CGFloat;
typedef struct { CGFloat x, y; } CGPoint;
typedef struct { CGFloat width, height; } CGSize;
typedef struct { CGPoint origin; CGSize size; } CGRect;

__attribute__((objc_root_class))
@interface NSObject
+ (instancetype)alloc;
- (instancetype)init;
@end

@interface NSString : NSObject
@end
@interface NSDictionary : NSObject
+ (instancetype)dictionary;
@end
@interface NSURL : NSObject
- (NSURL *)URLByDeletingLastPathComponent;
- (BOOL)isFileURL;
- (NSString *)scheme;
@end
@interface NSURLRequest : NSObject
- (NSURL *)URL;
@end
@interface NSBundle : NSObject
+ (NSBundle *)mainBundle;
- (NSURL *)URLForResource:(NSString *)name withExtension:(NSString *)ext;
@end

@interface UIColor : NSObject
+ (UIColor *)systemBackgroundColor;
@end
@interface UIResponder : NSObject
@end
@interface UIView : UIResponder
- (CGRect)bounds;
- (void)addSubview:(UIView *)view;
- (void)setAutoresizingMask:(NSUInteger)mask;
- (void)setBackgroundColor:(UIColor *)color;
- (void)setOpaque:(BOOL)opaque;
@end
@interface UIScrollView : UIView
- (void)setBounces:(BOOL)bounces;
- (void)setContentInsetAdjustmentBehavior:(NSInteger)behavior;
@end
@interface UIScreen : NSObject
+ (UIScreen *)mainScreen;
- (CGRect)bounds;
@end
@interface UIViewController : UIResponder
- (UIView *)view;
@end
@interface UIWindow : UIView
- (instancetype)initWithFrame:(CGRect)frame;
- (void)setRootViewController:(UIViewController *)controller;
- (void)makeKeyAndVisible;
@end
@interface UIApplication : UIResponder
+ (UIApplication *)sharedApplication;
- (void)setIdleTimerDisabled:(BOOL)disabled;
- (void)openURL:(NSURL *)url options:(NSDictionary *)options completionHandler:(void (^)(BOOL))done;
@end

@interface WKWebViewConfiguration : NSObject
- (void)setAllowsInlineMediaPlayback:(BOOL)allows;
- (void)setMediaTypesRequiringUserActionForPlayback:(NSUInteger)types;
@end
@interface WKNavigationAction : NSObject
- (NSURLRequest *)request;
@end
@interface WKWebView : UIView
- (instancetype)initWithFrame:(CGRect)frame configuration:(WKWebViewConfiguration *)configuration;
- (UIScrollView *)scrollView;
- (void)setNavigationDelegate:(id)delegate;
- (id)loadFileURL:(NSURL *)url allowingReadAccessToURL:(NSURL *)readAccessURL;
@end

extern int UIApplicationMain(int argc, char **argv, NSString *principalClass, NSString *delegateClass);

@interface AppDelegate : UIResponder {
  UIWindow *_window;
}
@end

@implementation AppDelegate

- (UIWindow *)window { return _window; }
- (void)setWindow:(UIWindow *)window { _window = window; }

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
  // The steps include 50 seconds with eyes closed, so the phone must not lock itself.
  [application setIdleTimerDisabled:YES];

  WKWebViewConfiguration *configuration = [[WKWebViewConfiguration alloc] init];
  [configuration setAllowsInlineMediaPlayback:YES];
  [configuration setMediaTypesRequiringUserActionForPlayback:0];

  UIViewController *controller = [[UIViewController alloc] init];
  UIView *root = [controller view];
  [root setBackgroundColor:[UIColor systemBackgroundColor]];

  WKWebView *web = [[WKWebView alloc] initWithFrame:[root bounds] configuration:configuration];
  [web setAutoresizingMask:18];                               // flexible width and height
  [web setOpaque:NO];
  [web setBackgroundColor:[UIColor systemBackgroundColor]];
  [[web scrollView] setBounces:NO];
  [[web scrollView] setContentInsetAdjustmentBehavior:2];     // never: the page handles the safe areas itself
  [web setNavigationDelegate:self];
  [root addSubview:web];

  NSURL *page = [[NSBundle mainBundle] URLForResource:@"index" withExtension:@"html"];
  [web loadFileURL:page allowingReadAccessToURL:[page URLByDeletingLastPathComponent]];

  _window = [[UIWindow alloc] initWithFrame:[[UIScreen mainScreen] bounds]];
  [_window setRootViewController:controller];
  [_window makeKeyAndVisible];
  return YES;
}

// The app's own page stays in the web view. Links to research papers open in Safari.
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(NSInteger))decide {
  NSURL *url = [[action request] URL];
  if (url == nil || [url isFileURL]) { decide(1); return; }
  [[UIApplication sharedApplication] openURL:url options:[NSDictionary dictionary] completionHandler:nil];
  decide(0);
}

@end

int main(int argc, char **argv) {
  return UIApplicationMain(argc, argv, nil, @"AppDelegate");
}
