(module
  (import "m" "m" (memory 1))
  ;; y[r] = the sum of A[r][c] * x[c]. cols is a multiple of 4. All are 32-bit floats, and the addresses are in bytes.
  (func (export "mv") (param $y i32) (param $a i32) (param $x i32) (param $rows i32) (param $cols i32)
    (local $p i32) (local $end i32) (local $e16 i32) (local $s v128) (local $t v128) (local $u v128) (local $v v128)
    (local.set $end (i32.add (local.get $x) (i32.shl (local.get $cols) (i32.const 2))))
    (local.set $e16 (i32.add (local.get $x) (i32.shl (i32.and (local.get $cols) (i32.const -16)) (i32.const 2))))
    (loop $row
      (local.set $s (v128.const i32x4 0 0 0 0)) (local.set $t (local.get $s)) (local.set $u (local.get $s)) (local.set $v (local.get $s))
      (local.set $p (local.get $x))
      (block $d (loop $w
        (br_if $d (i32.ge_u (local.get $p) (local.get $e16)))
        (local.set $s (f32x4.add (local.get $s) (f32x4.mul (v128.load (local.get $a)) (v128.load (local.get $p)))))
        (local.set $t (f32x4.add (local.get $t) (f32x4.mul (v128.load offset=16 (local.get $a)) (v128.load offset=16 (local.get $p)))))
        (local.set $u (f32x4.add (local.get $u) (f32x4.mul (v128.load offset=32 (local.get $a)) (v128.load offset=32 (local.get $p)))))
        (local.set $v (f32x4.add (local.get $v) (f32x4.mul (v128.load offset=48 (local.get $a)) (v128.load offset=48 (local.get $p)))))
        (local.set $a (i32.add (local.get $a) (i32.const 64))) (local.set $p (i32.add (local.get $p) (i32.const 64)))
        (br $w)))
      (block $d2 (loop $w2
        (br_if $d2 (i32.ge_u (local.get $p) (local.get $end)))
        (local.set $s (f32x4.add (local.get $s) (f32x4.mul (v128.load (local.get $a)) (v128.load (local.get $p)))))
        (local.set $a (i32.add (local.get $a) (i32.const 16))) (local.set $p (i32.add (local.get $p) (i32.const 16)))
        (br $w2)))
      (local.set $s (f32x4.add (f32x4.add (local.get $s) (local.get $t)) (f32x4.add (local.get $u) (local.get $v))))
      (f32.store (local.get $y) (f32.add (f32.add (f32x4.extract_lane 0 (local.get $s)) (f32x4.extract_lane 1 (local.get $s))) (f32.add (f32x4.extract_lane 2 (local.get $s)) (f32x4.extract_lane 3 (local.get $s)))))
      (local.set $y (i32.add (local.get $y) (i32.const 4)))
      (br_if $row (local.tee $rows (i32.sub (local.get $rows) (i32.const 1)))))))
