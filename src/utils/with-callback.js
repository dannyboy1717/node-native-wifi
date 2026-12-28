// Lets an async function take a callback as its last argument. Without one it
// returns the promise.
module.exports =
  func =>
  (...args) => {
    if (typeof args[args.length - 1] !== 'function') return func(...args);

    const callback = args.pop();
    func(...args)
      .then(
        result => callback(null, result),
        error => callback(error)
      )
      // An error in the callback is the app's own. Throw it where no promise
      // catches it, like any other callback in Node.
      .catch(error =>
        setImmediate(() => {
          throw error;
        })
      );
  };
