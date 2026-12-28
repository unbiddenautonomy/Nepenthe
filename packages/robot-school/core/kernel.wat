;; One dense layer over a batch, in 32-bit floats, sixteen products at a time on four running sums of four lanes.
;; Every product and every sum is rounded to 32 bits in this order, and `kernel.ts` holds the same lines in plain
;; JavaScript, so both give the same bits. `scripts/build-kernel.ts` turns this file into `core/kernel-bytes.ts`.
(module
  (memory (export "memory") 1)
  (func (export "dense")
    (param $x i32) (param $w i32) (param $bias i32) (param $y i32)
    (param $in i32) (param $out i32) (param $batch i32) (param $clamp i32)
    (local $row i32) (local $wp i32) (local $bp i32) (local $j i32) (local $i i32) (local $xi i32) (local $s f32)
    (local $a v128) (local $b v128) (local $c v128) (local $d v128)
    (local.set $row (i32.shl (local.get $in) (i32.const 2)))
    (loop $candidates
      (local.set $wp (local.get $w))
      (local.set $bp (local.get $bias))
      (local.set $j (local.get $out))
      (loop $outputs
        (local.set $a (v128.const f32x4 0 0 0 0))
        (local.set $b (v128.const f32x4 0 0 0 0))
        (local.set $c (v128.const f32x4 0 0 0 0))
        (local.set $d (v128.const f32x4 0 0 0 0))
        (local.set $xi (local.get $x))
        (local.set $i (local.get $in))
        (loop $inputs
          (local.set $a (f32x4.add (local.get $a) (f32x4.mul (v128.load (local.get $xi)) (v128.load (local.get $wp)))))
          (local.set $b (f32x4.add (local.get $b) (f32x4.mul (v128.load offset=16 (local.get $xi)) (v128.load offset=16 (local.get $wp)))))
          (local.set $c (f32x4.add (local.get $c) (f32x4.mul (v128.load offset=32 (local.get $xi)) (v128.load offset=32 (local.get $wp)))))
          (local.set $d (f32x4.add (local.get $d) (f32x4.mul (v128.load offset=48 (local.get $xi)) (v128.load offset=48 (local.get $wp)))))
          (local.set $xi (i32.add (local.get $xi) (i32.const 64)))
          (local.set $wp (i32.add (local.get $wp) (i32.const 64)))
          (br_if $inputs (local.tee $i (i32.sub (local.get $i) (i32.const 16)))))
        (local.set $a (f32x4.add (f32x4.add (local.get $a) (local.get $b)) (f32x4.add (local.get $c) (local.get $d))))
        (local.set $s (f32.add
          (f32.add (f32.add (f32.add (f32x4.extract_lane 0 (local.get $a)) (f32x4.extract_lane 1 (local.get $a))) (f32x4.extract_lane 2 (local.get $a))) (f32x4.extract_lane 3 (local.get $a)))
          (f32.load (local.get $bp))))
        (if (i32.and (local.get $clamp) (f32.lt (local.get $s) (f32.const 0))) (then (local.set $s (f32.const 0))))
        (f32.store (local.get $y) (local.get $s))
        (local.set $y (i32.add (local.get $y) (i32.const 4)))
        (local.set $bp (i32.add (local.get $bp) (i32.const 4)))
        (br_if $outputs (local.tee $j (i32.sub (local.get $j) (i32.const 1)))))
      (local.set $x (i32.add (local.get $x) (local.get $row)))
      (br_if $candidates (local.tee $batch (i32.sub (local.get $batch) (i32.const 1)))))))
