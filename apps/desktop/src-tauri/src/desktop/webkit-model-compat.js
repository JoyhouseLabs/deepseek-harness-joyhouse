// The pinned Harness models page uses both APIs on its first provider load.
(function () {
  'use strict'

  if (typeof Promise.withResolvers !== 'function') {
    Object.defineProperty(Promise, 'withResolvers', {
      configurable: true,
      writable: true,
      value: function withResolvers() {
        var resolve
        var reject
        var Constructor = this
        var promise = new Constructor(function (onResolve, onReject) {
          if (resolve !== undefined || reject !== undefined) throw new TypeError('Promise executor already called')
          resolve = onResolve
          reject = onReject
        })
        if (typeof resolve !== 'function' || typeof reject !== 'function') throw new TypeError('Invalid promise constructor')
        return { promise: promise, resolve: resolve, reject: reject }
      },
    })
  }

  if (typeof Array.prototype.toSorted !== 'function') {
    var sort = Array.prototype.sort
    Object.defineProperty(Array.prototype, 'toSorted', {
      configurable: true,
      writable: true,
      value: function toSorted(compare) {
        if (compare !== undefined && typeof compare !== 'function') throw new TypeError('Expected a comparison function')
        if (this == null) throw new TypeError('Expected an array-like object')
        var source = Object(this)
        var length = Math.min(Math.floor(+source.length), 9007199254740991)
        var copy = new Array(length > 0 ? length : 0)
        // toSorted reads through holes and always produces a plain, dense array.
        for (var index = 0; index < copy.length; index++) {
          Object.defineProperty(copy, index, {
            configurable: true, enumerable: true, writable: true, value: source[index],
          })
        }
        return sort.call(copy, compare)
      },
    })
  }
})()
