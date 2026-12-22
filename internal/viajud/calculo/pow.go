package calculo

import "math"

// Coefficients of the logarithm and of the exponential in pow.
const (
	ln2hi = 0x1.62e42fefa3800p-1
	ln2lo = 0x1.ef35793c76730p-45

	logA0 = -0x1p-1
	logA1 = 0x1.555555555556p-2 * -2
	logA2 = -0x1.0000000000006p-2 * -2
	logA3 = 0x1.999999959554ep-3 * 4
	logA4 = -0x1.555555529a47ap-3 * 4
	logA5 = 0x1.2495b9b4845e9p-3 * -8
	logA6 = -0x1.0002b8b263fc3p-3 * -8

	invLn2N   = 0x1.71547652b82fep0 * 128
	negLn2hiN = -0x1.62e42fefa0000p-8
	negLn2loN = -0x1.cf79abc9e3b3ap-47
	expShift  = 0x1.8p52

	expC2 = 0x1.ffffffffffdbdp-2
	expC3 = 0x1.555555555543cp-3
	expC4 = 0x1.55555cf172b91p-5
	expC5 = 0x1.1111167a4d017p-7
)

// pow is x**y with the last bit the C library gives. math.Pow is off by one unit in the last place every few calls,
// which shows in the factors of the statement and could flip a cent.
//
// Port of pow.c from ARM Optimized Routines, the implementation in glibc, with the operations fused exactly as in
// glibc's FMA build for x86-64. Copyright (c) 2018-2020, Arm Limited. SPDX-License-Identifier: MIT
func pow(x, y float64) float64 {
	// Index factors are positive and near 1, and month fractions are in (0, 1]: only the common path is ported.
	if !(x >= 0x1p-1022 && x <= math.MaxFloat64 && y > 0x1p-60 && y < 0x1p60) {
		return math.Pow(x, y)
	}
	ix := math.Float64bits(x)

	tmp := ix - 0x3fe6955500000000
	t := &powLogTab[(tmp>>45)%128]
	z := math.Float64frombits(ix - tmp&(0xfff<<52))
	kd := float64(int64(tmp) >> 52)

	r := math.FMA(z, t[0], -1)
	t1 := math.FMA(kd, ln2hi, t[1])
	t2 := t1 + r
	lo1 := math.FMA(kd, ln2lo, t[2])
	lo2 := (t1 - t2) + r
	ar := float64(logA0 * r)
	ar2 := float64(r * ar)
	ar3 := float64(r * ar2)
	hi := t2 + ar2
	lo3 := math.FMA(ar, r, -ar2)
	lo4 := (t2 - hi) + ar2
	p := math.FMA(ar2, math.FMA(math.FMA(r, logA6, logA5), ar2, math.FMA(logA4, r, logA3)), math.FMA(logA2, r, logA1))
	lo := math.FMA(ar3, p, lo1+lo2+lo3+lo4)
	logHi := hi + lo
	logLo := (hi - logHi) + lo

	ehi := float64(y * logHi)
	elo := math.FMA(y, logLo, math.FMA(logHi, y, -ehi))

	switch abs := math.Abs(ehi); {
	case abs < 0x1p-54:
		return 1 + ehi
	case abs >= 512:
		return math.Pow(x, y)
	}
	kd = math.FMA(ehi, invLn2N, expShift)
	ki := math.Float64bits(kd)
	kd -= expShift
	r = math.FMA(kd, negLn2loN, math.FMA(kd, negLn2hiN, ehi)) + elo
	idx := 2 * (ki % 128)
	tail := math.Float64frombits(powExpTab[idx])
	scale := math.Float64frombits(powExpTab[idx+1] + ki<<45)
	r2 := float64(r * r)
	e := math.FMA(math.FMA(expC3, r, expC2), r2, r+tail)
	e = math.FMA(math.FMA(r, expC5, expC4), float64(r2*r2), e)
	return math.FMA(e, scale, scale)
}
